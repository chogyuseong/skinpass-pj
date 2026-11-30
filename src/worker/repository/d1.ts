import type { D1Database } from '@cloudflare/workers-types';
import { compact } from '../../shared/engine/search.ts';
import type { FranchiseMenu, Product } from '../../shared/types/domain.ts';
import { SEARCH_LIMIT, type Repository } from './index.ts';

type Row = Record<string, unknown>;

function camelRow(row: Row): Row {
  return Object.fromEntries(Object.entries(row).map(([k, v]) => [k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()), v]));
}
const toProduct = (row: Row): Product => {
  const product = camelRow(row);
  return { ...product, cleanAlternativeIds: JSON.parse(String(product.cleanAlternativeIds)) } as Product;
};
const toMenu = (row: Row) => camelRow(row) as unknown as FranchiseMenu;

export function createD1Repository(db: D1Database): Repository {
  const all = async (sql: string, ...args: (string | number)[]) => (await db.prepare(sql).bind(...args).all<Row>()).results;
  return {
    async findByBarcode(code) {
      const row = await db.prepare('SELECT * FROM products WHERE barcode = ?').bind(code).first<Row>();
      return row ? toProduct(row) : null;
    },
    async findByIds(ids) {
      if (ids.length === 0) return [];
      return (await all(`SELECT * FROM products WHERE id IN (${ids.map(() => '?').join(', ')})`, ...ids)).map(toProduct);
    },
    async searchProducts(query) {
      if (!compact(query)) return [];
      return (await all(
        `SELECT * FROM products WHERE instr(lower(replace(brand || name, ' ', '')), ?) > 0 ORDER BY name LIMIT ?`,
        compact(query), SEARCH_LIMIT,
      )).map(toProduct);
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
