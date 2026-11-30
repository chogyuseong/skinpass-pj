/**
 * seedData.ts를 db/seed.sql로 바꾼다. 실행 파일은 generate-seed.ts다.
 */

import { FRANCHISE_MENUS, PRODUCTS } from '../src/shared/data/seedData.ts';

export const literal = (value: unknown): string => {
  if (value === null) return 'NULL';
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (typeof value === 'number') return String(value);
  const text = Array.isArray(value) ? JSON.stringify(value) : String(value);
  return `'${text.replaceAll("'", "''")}'`;
};
const snake = (key: string) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

function insert(table: string, rows: readonly object[], keepNewer = false): string {
  return rows
    .map((row) => {
      const entries = Object.entries(row).sort(([a], [b]) => a.localeCompare(b));
      const columns = entries.map(([k]) => snake(k));
      const values = entries.map(([, v]) => literal(v)).join(', ');
      if (!keepNewer) return `INSERT OR REPLACE INTO ${table} (${columns.join(', ')}) VALUES (${values});`;
      // ID나 바코드 중 하나라도 같으면 같은 상품으로 본다. D1에 다른 ID로 먼저 들어간 상품이 있어도 실패하지 않는다.
      // 이미 검수한 상품을 시드가 되돌리지 않도록 날짜가 더 새로울 때만 바꾼다.
      // 사람이 확인한 '우유 있음'은 시드가 지우지 못한다. '우유 없음' 검수는 시드 내용이 바뀌면 다시 확인해야 하므로 비운다.
      const keepMilk: Record<string, string> = {
        milk_on_label: `CASE WHEN ${table}.milk_on_label = 1 THEN 1 ELSE excluded.milk_on_label END`,
        verified_on: `CASE WHEN ${table}.milk_on_label = 1 THEN ${table}.verified_on ELSE excluded.verified_on END`,
      };
      const updates = columns.filter((c) => c !== 'id').map((c) => `${c} = ${keepMilk[c] ?? `excluded.${c}`}`).join(', ');
      return `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${values}) ON CONFLICT (id) DO UPDATE SET ${updates} WHERE excluded.updated_at > ${table}.updated_at ON CONFLICT (barcode) DO UPDATE SET ${updates} WHERE excluded.updated_at > ${table}.updated_at;`;
    })
    .join('\n');
}

export const buildSeedSql = () =>
  `-- npm run seed:generate 로 생성됩니다. 직접 수정하지 마세요.\n${insert('products', PRODUCTS, true)}\n${insert('franchise_menus', FRANCHISE_MENUS)}\n`;
