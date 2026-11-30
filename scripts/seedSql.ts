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

/**
 * 같은 상품이 두 행으로 나뉜 경우를 정리한다: 이 ID의 행은 바코드가 없고(또는 다르고), 같은 바코드를 가진 다른 행이 있을 때.
 * 그대로 INSERT하면 바코드 중복으로 파일 전체가 멈추므로, 이 ID의 행을 지우고 바코드가 있는 행 하나만 남긴다.
 * 지워지는 행에 '우유 있음'이 있으면 남는 행으로 옮긴다. 평소에는 아무 일도 하지 않는다.
 */
export function mergeDuplicate(id: string, barcode: string): string {
  const [i, b] = [literal(id), literal(barcode)];
  const stale = `SELECT 1 FROM products WHERE id = ${i} AND barcode IS NOT ${b}`;
  return [
    `UPDATE products SET milk_on_label = 1, verified_on = (SELECT verified_on FROM products WHERE id = ${i}) WHERE barcode = ${b} AND id <> ${i} AND milk_on_label IS NOT 1 AND EXISTS (${stale} AND milk_on_label = 1);`,
    `DELETE FROM products WHERE id = ${i} AND barcode IS NOT ${b} AND EXISTS (SELECT 1 FROM products WHERE barcode = ${b} AND id <> ${i});`,
  ].join('\n');
}

function insert(table: string, rows: readonly object[], keepNewer = false): string {
  return rows
    .map((row) => {
      const entries = Object.entries(row).sort(([a], [b]) => a.localeCompare(b));
      const columns = entries.map(([k]) => snake(k));
      const values = entries.map(([, v]) => literal(v)).join(', ');
      if (!keepNewer) return `INSERT OR REPLACE INTO ${table} (${columns.join(', ')}) VALUES (${values});`;
      // ID나 바코드 중 하나라도 같으면 같은 상품으로 본다. 둘이 서로 다른 행을 가리키면 mergeDuplicate가 먼저 한 행으로 정리한다.
      // 이미 검수한 상품을 시드가 되돌리지 않도록 날짜가 더 새로울 때만 바꾼다.
      // 사람이 확인한 '우유 있음'은 시드가 지우지 못한다. '우유 없음' 검수는 시드 내용이 바뀌면 다시 확인해야 하므로 비운다.
      const keepMilk: Record<string, string> = {
        milk_on_label: `CASE WHEN ${table}.milk_on_label = 1 THEN 1 ELSE excluded.milk_on_label END`,
        verified_on: `CASE WHEN ${table}.milk_on_label = 1 THEN ${table}.verified_on ELSE excluded.verified_on END`,
      };
      const updates = columns.filter((c) => c !== 'id').map((c) => `${c} = ${keepMilk[c] ?? `excluded.${c}`}`).join(', ');
      const { id, barcode } = row as { id: string; barcode: string | null };
      const merge = barcode ? `${mergeDuplicate(id, barcode)}\n` : '';
      return `${merge}INSERT INTO ${table} (${columns.join(', ')}) VALUES (${values}) ON CONFLICT (id) DO UPDATE SET ${updates} WHERE excluded.updated_at > ${table}.updated_at ON CONFLICT (barcode) DO UPDATE SET ${updates} WHERE excluded.updated_at > ${table}.updated_at;`;
    })
    .join('\n');
}

export const buildSeedSql = () =>
  `-- npm run seed:generate 로 생성됩니다. 직접 수정하지 마세요.\n${insert('products', PRODUCTS, true)}\n${insert('franchise_menus', FRANCHISE_MENUS)}\n`;
