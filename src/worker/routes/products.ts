/**
 * 상품 조회 API. 바코드, ID, 검색.
 */

import { Hono } from 'hono';
import { PRODUCTS } from '../../shared/data/seedData.ts';
import { normalizeBarcode } from '../../shared/engine/barcode.ts';
import { tryAnalyzeProduct } from '../../shared/engine/productAnalysis.ts';
import { matchByAlias, matchProductsByInitials } from '../../shared/engine/search.ts';
import { DEFAULT_PROFILE, type Product } from '../../shared/types/domain.ts';
import type { Env } from '../env.ts';
import { getRepository, type Repository } from '../repository/index.ts';
import { hasOtherId, withoutTwins } from '../repository/twins.ts';
import { isLimited } from '../security.ts';

/** 적힌 내용이 얼마나 엄격하게 판정되는지. 2 유제품, 1 교차오염 문구만(설정을 켠 사용자만 차단), 0 없음. */
const strictness = (p: Product): number => {
  const blocked = (strictCrossContamination: boolean) => tryAnalyzeProduct(p, { ...DEFAULT_PROFILE, strictDairyFree: true, strictCrossContamination })?.grade === 'DAIRY_BLOCKED';
  return blocked(false) ? 2 : blocked(true) ? 1 : 0;
};

/** 내장 상품의 내용은 그대로 두고 '우유 있음'만 얹는다. */
const withMilk = (owner: Product, row: Product): Product => ({ ...owner, milkOnLabel: true, verifiedOn: row.verifiedOn });

/**
 * 내장 상품(owner)의 바코드로 찾은 행을 그 상품의 정보로 써도 되는지 정한다. 쓸 수 없으면 null(앱은 내장 정보를 보여 준다).
 * 행이 다른 내장 상품의 ID를 갖고 있으면 내용을 믿을 수 없다(트레비를 열었는데 아몬드가 나온다). 이때는
 * - '우유 있음'이면 내장 정보에 그것만 얹어 전한다.
 * - 내장 정보보다 오래되지 않았고 더 엄격하면(유제품이 적혀 있으면) 행을 그대로 전한다. 이름이 다르더라도 차단 표시를 잃는 것보다 낫다(독립 리뷰 15-5).
 *   더 엄격한지 비교하지 않으면, 교차오염 문구만 있는 행이 내장 상품의 '차단'을 '확인되지 않음'으로 바꾼다.
 * - 그 밖에는 쓰지 않는다. 쓰면 내장 정보의 차단이 다른 상품의 "확인되지 않음"으로 바뀐다(독립 리뷰 15-3).
 */
function ownRow(row: Product, owner: Product): Product | null {
  if (!hasOtherId(row, owner)) return row;
  if (row.milkOnLabel === true) return withMilk(owner, row);
  return row.updatedAt >= owner.updatedAt && strictness(row) > strictness(owner) ? row : null;
}

/**
 * 바코드로 상품을 찾는다. 내장 상품의 바코드인데 쓸 행이 없으면, 그 상품의 ID 행에 '우유 있음'이 있는지 본다.
 * 그 행의 바코드가 비었거나 다른 값일 수 있다(시드의 바코드를 바꿨는데 시드 적용이 멈춘 동안 등, 독립 리뷰 15-1).
 */
async function findScanned(repository: Repository, code: string): Promise<Product | null> {
  const row = await repository.findByBarcode(code);
  const owner = PRODUCTS.find((p) => p.barcode === code);
  if (!owner) return row;
  const own = row && ownRow(row, owner);
  if (own) return own;
  const [byId] = await repository.findByIds([owner.id]);
  return byId?.milkOnLabel === true ? withMilk(owner, byId) : null;
}

/**
 * 내장 상품들의 '서버에 있는 정보'를 찾는다. ID로 먼저 찾고, 없으면 바코드로 찾는다.
 * 바코드로도 찾는 이유: 시드에 들어오기 전에 검수된 상품은 D1에 다른 ID(b-바코드)로 남아 있을 수 있다.
 * 두 행이 모두 있으면 저장소가 '우유 있음'을 합쳐서 돌려준다(repository/d1.ts의 withSplitRows).
 * ID로만 찾으면 그 행의 '우유 있음'을 놓쳐, 앱이 내장 정보로 '확인되지 않음'을 보여 준다(시드를 적용하면 ID가 맞춰진다).
 */
async function resolveBundled(repository: Repository, bundled: readonly Product[]): Promise<Product[]> {
  // 상품마다 따로 조회하면 요청 하나의 조회 한도를 넘는다. 묶어서 찾고 바코드로 짝을 맞춘다.
  // 목록을 잘라 내지 않는다. 잘린 상품의 '우유 있음'이 빠져 앱이 내장 정보로 '확인되지 않음'을 보여 준다.
  const byId = await repository.findByIds(bundled.map((p) => p.id));
  const missing = bundled.filter((p) => p.barcode !== null && !byId.some((row) => row.id === p.id));
  const rows = new Map((await repository.findByBarcodes(missing.map((p) => p.barcode!))).map((row) => [row.barcode, row]));
  const found = missing.flatMap((owner) => {
    const row = rows.get(owner.barcode);
    return row ? ownRow(row, owner) ?? [] : [];
  });
  return [...byId, ...found];
}

export const products = new Hono<{ Bindings: Env }>()
  // 알레르기 정보가 바뀌면 바로 반영되어야 하므로 중간 캐시에 남기지 않는다.
  .use(async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
  })
  .get('/id/:id', async (c) => {
    const id = c.req.param('id');
    if (!/^[\w-]{1,40}$/.test(id)) return c.json({ message: '상품을 다시 선택해 주세요.' }, 400);
    const repository = getRepository(c.env.DB);
    // 내장 상품이면 바코드로도 찾는다(위 resolveBundled 참고). 그 밖의 ID는 ID로만 찾는다.
    const bundled = PRODUCTS.find((p) => p.id === id);
    const [product] = bundled ? await resolveBundled(repository, [bundled]) : await repository.findByIds([id]);
    if (!product) return c.json({ message: '상품을 찾을 수 없습니다.' }, 404);
    return c.json({ product, alternatives: await repository.findByIds(product.cleanAlternativeIds) });
  })
  .get('/barcode/:code', async (c) => {
    const raw = c.req.param('code');
    if (!/^\d{8,14}$/.test(raw)) return c.json({ message: '바코드 숫자를 다시 확인해 주세요.' }, 400);
    const code = normalizeBarcode(raw);
    const repository = getRepository(c.env.DB);
    const product = await findScanned(repository, code);
    if (!product) return c.json({ message: '아직 등록되지 않은 상품입니다.' }, 404);
    return c.json({ product, alternatives: await repository.findByIds(product.cleanAlternativeIds) });
  })
  .get('/search', async (c) => {
    // 검색은 표 전체를 훑는 유일한 조회라서 한 주소가 지나치게 부르지 못하게 한다. 걸리면 앱은 내장 상품에서 찾는다.
    if (await isLimited(c, c.env.SEARCH_LIMITER)) return c.json({ message: '요청이 많았습니다. 잠시 후 다시 시도해 주세요.' }, 429);
    const q = (c.req.query('q') ?? '').slice(0, 40);
    const repository = getRepository(c.env.DB);
    const named = await repository.searchProducts(q);
    // 영문 별칭과 초성은 내장 상품에만 붙어 있다. 그 상품들의 '서버에 있는 최신 정보'를 찾아 함께 돌려준다.
    // 이렇게 하지 않으면 앱이 내장 정보로 목록을 그려, 서버에 '우유 있음'이 있어도 '확인되지 않음'으로 보인다.
    const matched = [...new Set([...matchByAlias(PRODUCTS, q), ...matchProductsByInitials(PRODUCTS, q)])];
    // 이름과 별칭으로 함께 찾았거나 두 행으로 나뉜 상품은 한 번만 보낸다.
    return c.json({ products: withoutTwins([...named, ...(await resolveBundled(repository, matched))]) });
  });
