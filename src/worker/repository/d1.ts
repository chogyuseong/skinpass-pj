/**
 * D1(SQLite) 조회. 값은 반드시 bind로 넘긴다. 문자열을 SQL에 이어 붙이지 않는다.
 *
 * 부분 일치 검색에 패턴 비교 대신 instr를 쓴다. D1은 긴 한글 패턴을 거절하기 때문이다(로컬 SQLite에서는 재현되지 않는다).
 */

import type { D1Database } from '@cloudflare/workers-types';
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

export function createD1Repository(db: D1Database): Repository {
  const all = async (sql: string, ...args: (string | number)[]) => (await db.prepare(sql).bind(...args).all<Row>()).results;
  /**
   * 유효기간이 지났거나 신고된 상품의 검수 날짜를 거둔다. 상품을 돌려주는 조회는 모두 이 함수를 거쳐야 한다.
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
  return {
    async findByBarcode(code) {
      const row = await db.prepare('SELECT * FROM products WHERE barcode = ?').bind(code).first<Row>();
      return row ? ((await withReports([toProduct(row)]))[0] ?? null) : null;
    },
    async findByIds(ids) {
      if (ids.length === 0) return [];
      return withReports((await all(`SELECT * FROM products WHERE id IN (${ids.map(() => '?').join(', ')})`, ...ids)).map(toProduct));
    },
    async searchProducts(query) {
      if (!compact(query)) return [];
      return withReports((await all(
        `SELECT * FROM products WHERE instr(lower(replace(brand || name, ' ', '')), ?) > 0 ORDER BY name LIMIT ?`,
        compact(query), SEARCH_LIMIT,
      )).map(toProduct));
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
