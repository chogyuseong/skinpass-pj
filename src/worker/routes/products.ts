/**
 * 상품 조회 API. 바코드, ID, 검색.
 */

import { Hono } from 'hono';
import { PRODUCTS } from '../../shared/data/seedData.ts';
import { normalizeBarcode } from '../../shared/engine/barcode.ts';
import { matchByAlias, matchProductsByInitials } from '../../shared/engine/search.ts';
import type { Product } from '../../shared/types/domain.ts';
import type { Env } from '../env.ts';
import { getRepository, type Repository } from '../repository/index.ts';
import { withoutTwins } from '../repository/twins.ts';
import { isLimited } from '../security.ts';

/**
 * 내장 상품들의 '서버에 있는 정보'를 찾는다. ID로 먼저 찾고, 없으면 바코드로 찾는다.
 * 바코드로도 찾는 이유: 시드에 들어오기 전에 검수된 상품은 D1에 다른 ID(b-바코드)로 남아 있을 수 있다.
 * 두 행이 모두 있으면 저장소가 '우유 있음'을 합쳐서 돌려준다(repository/d1.ts의 withSplitRows).
 * ID로만 찾으면 그 행의 '우유 있음'을 놓쳐, 앱이 내장 정보로 '확인되지 않음'을 보여 준다(시드를 적용하면 ID가 맞춰진다).
 */
async function resolveBundled(repository: Repository, bundled: readonly Product[]): Promise<Product[]> {
  // D1은 한 조회에 넣을 수 있는 값의 수에 한도가 있다. 내장 상품이 늘어도 넘지 않게 자른다.
  const wanted = bundled.slice(0, 50);
  const byId = await repository.findByIds(wanted.map((p) => p.id));
  const missing = wanted.filter((p) => p.barcode !== null && !byId.some((row) => row.id === p.id));
  const byBarcode = await Promise.all(missing.map((p) => repository.findByBarcode(p.barcode!)));
  const found = byBarcode.flatMap((row, i) => {
    if (!row) return [];
    // 바코드의 행이 다른 내장 상품의 ID를 갖고 있으면 내용을 믿을 수 없다(트레비를 열었는데 아몬드가 나온다).
    // 내장 정보를 그대로 쓰고 '우유 있음'만 전한다. 우유 있음도 아니면 찾지 못한 것으로 본다(앱은 내장 정보를 보여 준다).
    if (!PRODUCTS.some((p) => p.id === row.id && p.id !== missing[i]!.id)) return [row];
    return row.milkOnLabel === true ? [{ ...missing[i]!, milkOnLabel: true, verifiedOn: row.verifiedOn }] : [];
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
    const product = await repository.findByBarcode(code);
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
