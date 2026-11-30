/**
 * D1(SQLite) 조회. 값은 반드시 bind로 넘긴다. 문자열을 SQL에 이어 붙이지 않는다.
 *
 * 부분 일치 검색에 패턴 비교 대신 instr를 쓴다. D1은 긴 한글 패턴을 거절하기 때문이다(로컬 SQLite에서는 재현되지 않는다).
 */

import type { D1Database } from '@cloudflare/workers-types';
import { PRODUCTS } from '../../shared/data/seedData.ts';
import { isVerifiedMilkFree, todayInKorea } from '../../shared/engine/dairyVerdict.ts';
import { compact } from '../../shared/engine/search.ts';
import type { FranchiseMenu, Product } from '../../shared/types/domain.ts';
import { SEARCH_LIMIT, type Repository } from './index.ts';

type Row = Record<string, unknown>;

function camelRow(row: Row): Row {
  return Object.fromEntries(Object.entries(row).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()), v]));
}
const toProduct = (row: Row): Product => {
  const product = camelRow(row);
  return {
    ...product,
    cleanAlternativeIds: JSON.parse(String(product.cleanAlternativeIds)),
    // SQLite에는 참·거짓이 없어 0과 1로 저장한다. 열을 추가하기 전의 D1에서는 값이 없으므로 null이 된다.
    milkOnLabel: product.milkOnLabel === 1 ? true : product.milkOnLabel === 0 ? false : null,
    verifiedOn: typeof product.verifiedOn === 'string' ? product.verifiedOn : null,
  } as Product;
};
const toMenu = (row: Row) => camelRow(row) as unknown as FranchiseMenu;

/** 이 행이 어느 내장 상품인지. ID나 바코드 중 하나라도 같으면 같은 상품으로 본다. 내장 상품이 아니면 undefined. */
const bundledOf = (row: Product) => PRODUCTS.find((p) => p.id === row.id || (p.barcode !== null && p.barcode === row.barcode));

export function createD1Repository(db: D1Database): Repository {
  const all = async (sql: string, ...args: (string | number)[]) => (await db.prepare(sql).bind(...args).all<Row>()).results;
  /**
   * 유효기간이 지났거나 신고된 상품의 검수 날짜를 거둔다. 직접 부르지 말고 아래 finish를 거친다.
   * 신고 기록을 읽지 못하면 신고가 없다고 보지 않고, 검수를 인정하지 않는다.
   */
  const withReports = async (stored: Product[]): Promise<Product[]> => {
    // 기기의 시계가 틀려도 지나간 검수나 미래 날짜의 검수가 인정되지 않도록 서버에서 먼저 거둔다.
    const today = todayInKorea();
    const products = stored.map((p) => (p.milkOnLabel === false && p.verifiedOn !== null && !isVerifiedMilkFree(p, today) ? { ...p, verifiedOn: null } : p));
    const codes = products.flatMap((p) => (p.verifiedOn && p.barcode ? [p.barcode] : []));
    if (codes.length === 0) return products;
    let rows: Row[] | null = null;
    try {
      rows = await all(`SELECT barcode, last_reported_on FROM label_reports WHERE barcode IN (${codes.map(() => '?').join(', ')})`, ...codes);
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
   * - '우유 있음'만 옮긴다. '우유 없음'이나 원재료는 옮기지 않으므로 판정이 느슨해지는 일은 없다.
   * - 날짜를 비교하지 않는다. 어느 쪽이 맞는지 사람이 정하기 전까지는 엄격한 쪽을 따른다.
   *   시드 ID의 행이 다른 바코드를 가진 경우(SQL이 UNIQUE 오류로 멈추는 경우)도 같다.
   * - 두 행을 실제로 합치는 일은 scripts/seedSql.ts의 mergeDuplicate가 한다. 여기서는 D1을 바꾸지 않는다.
   * - 시드에 없는 상품은 두 행을 이어 줄 기준이 없어 대상이 아니다.
   * 고칠 때 확인할 테스트: tests/worker.test.ts의 "같은 상품이 D1에서 두 행으로 나뉜 경우".
   */
  const withSplitRows = async (products: Product[]): Promise<Product[]> => {
    const twins = [...new Set(products.flatMap((p) => { const b = bundledOf(p); return b && b.barcode !== null && p.milkOnLabel !== true ? [b] : []; }))];
    if (twins.length === 0) return products;
    const marks = twins.map(() => '?').join(', ');
    const milk = (await all(
      `SELECT * FROM products WHERE milk_on_label = 1 AND (id IN (${marks}) OR barcode IN (${marks}))`,
      ...twins.map((p) => p.id), ...twins.map((p) => p.barcode!),
    )).map(toProduct);
    return products.map((p) => {
      const bundled = bundledOf(p);
      const found = bundled && p.milkOnLabel !== true ? milk.find((row) => bundledOf(row) === bundled) : undefined;
      return found ? { ...p, milkOnLabel: true, verifiedOn: found.verifiedOn } : p;
    });
  };
  /** 두 행이 함께 나온 상품은 바코드가 있는 행만 남긴다. 서로 다른 바코드를 가진 행은 다른 포장일 수 있어 둘 다 남긴다. */
  const withoutTwins = (products: Product[]) =>
    products.filter((p) => p.barcode !== null || !products.some((other) => other !== p && other.barcode !== null && bundledOf(p) !== undefined && bundledOf(other) === bundledOf(p)));
  /** 상품을 돌려주는 조회는 모두 이 함수를 거쳐야 한다. */
  const finish = async (rows: Row[]): Promise<Product[]> => {
    const products = await withReports(rows.map(toProduct));
    // 검수 열을 추가하기 전의 D1에는 합칠 '우유 있음'이 없다. 없는 열을 조회하면 오류가 나므로 건너뛴다.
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
      return finish(await all(`SELECT * FROM products WHERE id IN (${ids.map(() => '?').join(', ')})`, ...ids));
    },
    async searchProducts(query) {
      if (!compact(query)) return [];
      return finish(await all(
        `SELECT * FROM products WHERE instr(lower(replace(brand || name, ' ', '')), ?) > 0 ORDER BY name LIMIT ?`,
        compact(query), SEARCH_LIMIT,
      ));
    },
    async listMenus({ q, category, trapsOnly }) {
      return (await all(
        `SELECT * FROM franchise_menus
         WHERE (?1 = '' OR category = ?1)
           AND (?2 = 0 OR (hidden_trap_note IS NOT NULL AND dairy_status <> 'none'))
           AND instr(lower(replace(brand_name || menu_name, ' ', '')), ?3) > 0
         ORDER BY brand_name, menu_name`,
        category ?? '', trapsOnly ? 1 : 0, compact(q),
      )).map(toMenu);
    },
  };
}
