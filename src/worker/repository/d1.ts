/**
 * D1(SQLite) 조회. 값은 반드시 bind로 넘긴다. 문자열을 SQL에 이어 붙이지 않는다.
 *
 * 부분 일치 검색에 패턴 비교 대신 instr를 쓴다. D1은 긴 한글 패턴을 거절하기 때문이다(로컬 SQLite에서는 재현되지 않는다).
 * 낱말 여러 개(2027-01-01, QA-20)와 숨은 함정의 말 목록(QA-26)은 json_each로 JSON 하나를 바인딩해 받는다.
 * 낱말 수만큼 물음표를 늘리지 않으므로 값의 수(100개 한도)가 늘지 않고, 검색은 지금처럼 한 번의 조회다.
 */

import type { D1Database } from '@cloudflare/workers-types';
import { isVerifiedMilkFree, todayInKorea } from '../../shared/engine/dairyVerdict.ts';
import { isDairyBlocked } from '../../shared/engine/productAnalysis.ts';
import { compact, OBVIOUS_DAIRY, searchWords } from '../../shared/engine/search.ts';
import { productSchema, type FranchiseMenu, type Product } from '../../shared/types/domain.ts';
import { SEARCH_LIMIT, type Repository } from './index.ts';
import { isCrossed, linkedTo, twinFinder, withoutTwins } from './twins.ts';

type Row = Record<string, unknown>;

function camelRow(row: Row): Row {
  return Object.fromEntries(Object.entries(row).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()), v]));
}
const toProduct = (row: Row): Product => {
  const product = camelRow(row);
  // SQLite에는 참·거짓이 없어 0과 1로 저장한다. 열을 추가하기 전의 D1에서는 값이 없으므로 null이 된다.
  const milkOnLabel = product.milkOnLabel === 1 ? true : product.milkOnLabel === 0 ? false : null;
  // 형식이 틀린 날짜를 그대로 보내면 앱의 스키마 검사에서 응답 전체가 버려져 '우유 있음'까지 사라진다(독립 리뷰 14-4, 15-8).
  // 수정 날짜가 틀리면 가장 오래된 날짜로 바꾼다. 내장 정보가 이기더라도 '우유 있음'은 이어진다(newerProduct).
  // 대신 언제 고친 값인지 알 수 없으므로 '우유 없음' 검수는 인정하지 않는다.
  const dated = productSchema.shape.updatedAt.safeParse(product.updatedAt).success;
  const verifiedOn = productSchema.shape.verifiedOn.safeParse(product.verifiedOn).data ?? null;
  return {
    ...product,
    cleanAlternativeIds: JSON.parse(String(product.cleanAlternativeIds)),
    milkOnLabel,
    verifiedOn: dated || milkOnLabel === true ? verifiedOn : null,
    updatedAt: dated ? product.updatedAt : '1970-01-01',
  } as Product;
};
const toMenu = (row: Row) => camelRow(row) as unknown as FranchiseMenu;

// D1은 한 조회에 값을 100개까지만 받는다. 넘으면 오류(500)가 되어 '우유 있음'이 화면에 전달되지 않으므로 나눠서 조회한다.
// 요청 하나의 조회 수에도 한도(무료 요금제 50번)가 있어, 상품마다 따로 조회하지 않고 묶는다.
// 이 구조로 견디는 크기: 내장 상품 500개가 모두 걸리는 검색은 최대 34번 조회하고, 800개면 51번으로 한도를 넘을 수 있다(독립 리뷰 16에서 측정).
// 고칠 때 확인할 테스트: tests/largeCatalog.test.ts(조회 수), tests/catalogCost.test.ts(계산량)
const CHUNK = 90;
// 나뉜 행을 찾을 때는 내장 상품 하나에 값 두 개(ID, 바코드)를 쓴다.
const TWIN_CHUNK = 45;

// 검색할 글. search.ts의 compact처럼 띄어쓰기를 지우고 소문자로 맞춘다. SQL 문장의 고정된 부분이고 값은 들어가지 않는다.
const PRODUCT_TEXT = "lower(replace(brand || name, ' ', ''))";
const MENU_TEXT = "lower(replace(brand_name || menu_name, ' ', ''))";
/** 메뉴 이름에 OBVIOUS_DAIRY[key]의 말이 하나라도 있는지. 말 목록은 ?4에 JSON으로 바인딩한다. */
const hasWord = (key: 'words' | 'hidden') => `EXISTS (SELECT 1 FROM json_each(?4, '$.${key}') WHERE instr(lower(replace(menu_name, ' ', '')), value) > 0)`;

export function createD1Repository(db: D1Database): Repository {
  const all = async (sql: string, ...args: (string | number)[]) => (await db.prepare(sql).bind(...args).all<Row>()).results;
  /** 값이 많으면 나눠서 조회한다. sql은 물음표 목록을 받아 조회문을 만든다. */
  const allIn = async (values: readonly string[], sql: (marks: string) => string): Promise<Row[]> => {
    const rows: Row[] = [];
    for (let i = 0; i < values.length; i += CHUNK) {
      const part = values.slice(i, i + CHUNK);
      rows.push(...(await all(sql(part.map(() => '?').join(', ')), ...part)));
    }
    return rows;
  };
  /**
   * 유효기간이 지났거나 신고된 상품의 검수 날짜를 거둔다. 직접 부르지 말고 아래 finish를 거친다.
   * 신고 기록을 읽지 못하면 신고가 없다고 보지 않고, 검수를 인정하지 않는다.
   */
  const withReports = async (stored: Product[]): Promise<Product[]> => {
    // 기기의 시계가 틀려도 지나간 검수나 미래 날짜의 검수가 인정되지 않도록 서버에서 먼저 거둔다.
    const today = todayInKorea();
    // ID와 바코드가 서로 다른 내장 상품을 가리키는 행의 검수도 거둔다(twins.ts의 isCrossed).
    const products = stored.map((p) => (p.milkOnLabel === false && p.verifiedOn !== null && (isCrossed(p) || !isVerifiedMilkFree(p, today)) ? { ...p, verifiedOn: null } : p));
    const codes = products.flatMap((p) => (p.verifiedOn && p.barcode ? [p.barcode] : []));
    if (codes.length === 0) return products;
    let rows: Row[] | null = null;
    try {
      rows = await allIn([...new Set(codes)], (marks) => `SELECT barcode, last_reported_on FROM label_reports WHERE barcode IN (${marks})`);
    } catch (error) {
      console.error('label_reports', error);
    }
    const reported = new Map((rows ?? []).map((row) => [String(row.barcode), String(row.last_reported_on)]));
    return products.map((p) => {
      const last = p.barcode ? reported.get(p.barcode) : undefined;
      return rows === null || (last !== undefined && p.verifiedOn !== null && last >= p.verifiedOn) ? { ...p, verifiedOn: null } : p;
    });
  };
  /**
   * 같은 상품이 두 행(시드 ID의 행과 바코드의 행)으로 나뉘어 있으면, 한 행의 '우유 있음'을 다른 행에도 적용한다.
   *
   * 왜 필요한가: 조회는 ID나 바코드 하나로 한 행만 찾는다. 다른 행에만 '우유 있음'이 있으면 놓치고,
   * 찾은 행이 '우유 없음' 검수라면 바코드를 비췄을 때 "우유 표시 없음"까지 나올 수 있다.
   *
   * - '우유 있음'만 옮긴다. '우유 없음'이나 원재료는 옮기지 않는다.
   * - 다른 행에 유제품이 적혀 있으면(교차오염 문구 포함, 사용자의 설정과 상관없이 엄격하게), 이 행의 '우유 없음' 검수를 인정하지 않는다(확인되지 않음이 된다).
   *   '우유 있음'으로 바꾸지 않는 이유: 사람이 포장지에서 확인했다는 뜻이라 엔진의 결과로 채우면 안 된다.
   * - 날짜를 비교하지 않는다. 어느 쪽이 맞는지 사람이 정하기 전까지는 엄격한 쪽을 따른다.
   *   행이 다른 바코드를 갖거나 다른 내장 상품에 걸쳐 있어도 같다(twins.ts의 linkedTo).
   * - 두 행을 실제로 합치는 일은 scripts/seedSql.ts의 mergeDuplicate가 한다. 여기서는 D1을 바꾸지 않는다.
   * - 시드에 없는 상품은 두 행을 이어 줄 기준이 없어 대상이 아니다.
   * 고칠 때 확인할 테스트: tests/worker.test.ts의 "같은 상품이 D1에서 두 행으로 나뉜 경우".
   */
  const withSplitRows = async (products: Product[]): Promise<Product[]> => {
    const bundled = [...new Set(products.flatMap((p) => (p.milkOnLabel === true ? [] : linkedTo(p).filter((b) => b.barcode !== null))))];
    const rows: Product[] = [];
    for (let i = 0; i < bundled.length; i += TWIN_CHUNK) {
      const part = bundled.slice(i, i + TWIN_CHUNK);
      const marks = part.map(() => '?').join(', ');
      rows.push(...(await all(
        `SELECT * FROM products WHERE id IN (${marks}) OR barcode IN (${marks})`,
        ...part.map((p) => p.id), ...part.map((p) => p.barcode!),
      )).map(toProduct));
    }
    const twinsOf = twinFinder(rows);
    return products.map((p) => {
      if (p.milkOnLabel === true) return p;
      const others = twinsOf(p).filter((row) => row.id !== p.id);
      const milk = others.find((row) => row.milkOnLabel === true);
      if (milk) return { ...p, milkOnLabel: true, verifiedOn: milk.verifiedOn };
      return p.milkOnLabel === false && others.some(isDairyBlocked) ? { ...p, verifiedOn: null } : p;
    });
  };
  /** 상품을 돌려주는 조회는 모두 이 함수를 거쳐야 한다. */
  const finish = async (rows: Row[]): Promise<Product[]> => {
    const products = await withReports(rows.map(toProduct));
    // 검수 열을 추가하기 전의 D1에는 합칠 '우유 있음'도 거둘 검수도 없으므로 조회를 아낀다.
    const verifiable = rows.some((row) => 'milk_on_label' in row);
    return withoutTwins(verifiable ? await withSplitRows(products) : products);
  };
  return {
    async findByBarcode(code) {
      const row = await db.prepare('SELECT * FROM products WHERE barcode = ?').bind(code).first<Row>();
      return row ? ((await finish([row]))[0] ?? null) : null;
    },
    async findByIds(ids) {
      if (ids.length === 0) return [];
      return finish(await allIn([...new Set(ids)], (marks) => `SELECT * FROM products WHERE id IN (${marks})`));
    },
    async findByBarcodes(codes) {
      if (codes.length === 0) return [];
      return finish(await allIn([...new Set(codes)], (marks) => `SELECT * FROM products WHERE barcode IN (${marks})`));
    },
    async searchProducts(query) {
      const words = searchWords(query);
      if (words.length === 0) return [];
      // 낱말이 모두 들어 있는 상품을 찾고, 검색어 전체가 이어진 말로 맞는 것을 위에 둔다(shared/engine/search.ts의 matchProducts).
      // 낱말 목록은 JSON 하나(?1)로 바인딩한다. 낱말 수와 상관없이 값은 3개이고 조회는 한 번이다.
      return finish(await all(
        `SELECT * FROM products
         WHERE NOT EXISTS (SELECT 1 FROM json_each(?1) WHERE instr(${PRODUCT_TEXT}, value) = 0)
         ORDER BY instr(${PRODUCT_TEXT}, ?2) = 0, name LIMIT ?3`,
        JSON.stringify(words), compact(query), SEARCH_LIMIT,
      ));
    },
    async listMenus({ q, category, trapsOnly }) {
      // 숨은 함정의 조건은 search.ts의 isDairyTrap과 같다. 말 목록(OBVIOUS_DAIRY)을 JSON 하나(?4)로 받는다.
      return (await all(
        `SELECT * FROM franchise_menus
         WHERE (?1 = '' OR category = ?1)
           AND (?2 = 0 OR (hidden_trap_note IS NOT NULL AND dairy_status = 'contains' AND (${hasWord('hidden')} OR NOT (
             category IN (SELECT value FROM json_each(?4, '$.categories'))
             OR brand_name IN (SELECT value FROM json_each(?4, '$.brands'))
             OR ${hasWord('words')}))))
           AND NOT EXISTS (SELECT 1 FROM json_each(?3) WHERE instr(${MENU_TEXT}, value) = 0)
         ORDER BY instr(${MENU_TEXT}, ?5) = 0, brand_name, menu_name`,
        category ?? '', trapsOnly ? 1 : 0, JSON.stringify(searchWords(q)), JSON.stringify(OBVIOUS_DAIRY), compact(q),
      )).map(toMenu);
    },
  };
}
