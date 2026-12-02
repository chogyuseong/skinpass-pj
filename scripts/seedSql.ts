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
 * 같은 상품이 두 행으로 나뉜 경우를 정리한다. INSERT 바로 앞에 붙여 쓴다.
 *
 * 나뉘는 경우: 이 ID의 행에는 바코드가 없고, 같은 바코드를 가진 행이 다른 ID로 따로 있다.
 * 그대로 INSERT하면 바코드 중복으로 파일 전체가 멈추므로 아래 순서로 한 행만 남긴다. 평소에는 세 문장 모두 아무 일도 하지 않는다.
 *
 * 1. 이 ID의 행에 '우유 있음'이 있으면 바코드가 있는 행으로 옮긴다. 날짜(updated_at)도 더 새로운 쪽으로 맞춘다.
 *    날짜를 옮기지 않으면, 그 확인보다 오래된 '우유 없음' 검수가 날짜 비교를 통과해 '우유 있음'을 덮을 수 있다.
 * 2. 바코드가 없는 이 ID의 행을 지운다.
 * 3. rekey가 true면 남은 행의 ID를 이 ID로 바꾼다. 앱은 내장 상품을 시드 ID로 조회하므로(최근 본 상품, 대체품, 예시),
 *    남은 행이 다른 ID면 그 조회가 404가 되어 '우유 있음'이 화면에 전달되지 않는다.
 *    남은 행이 다른 내장 상품의 ID를 갖고 있었다면 '우유 없음' 검수를 비운다. 어느 상품의 포장지를 본 것인지 알 수 없는데,
 *    ID를 맞추고 나면 서버(twins.ts의 isCrossed)가 그 사실을 알아낼 수 없어 "우유 표시 없음"이 나온다(독립 리뷰 16-2).
 *    그 행이 원래 '우유 있음'이면 ID를 바꾸지 않고 NOT NULL 오류로 멈춘다. 바꾸면 원래 ID의 상품이 우유 있음을 잃는다(독립 리뷰 17-2).
 *    1에서 옮겨 온 우유 있음은 원래 이 ID의 것이므로 멈추지 않는다(독립 리뷰 18-2).
 *    검수 도구가 시드에 없는 상품에 임시로 붙인 ID(b-바코드)는 권위가 없으므로 rekey를 false로 둔다.
 *
 * 이 ID의 행이 '다른 바코드'를 갖고 있고 이 바코드의 행도 따로 있으면 손대지 않고 멈춘다. 그 행의 검수는 그 바코드의
 * 포장지를 본 것이라 자동으로 옮기거나 지우면 안 된다. 맨 앞의 문장(conflict)이 일부러 UNIQUE 오류를 내고, 사람이 어느 쪽이 맞는지 정한다(docs/operations.md).
 * INSERT에 맡기지 않는 이유: 날짜 비교에서 지면 INSERT가 오류 없이 아무 일도 하지 않아, 새 '우유 있음' 검수가 조용히 사라진다.
 *
 * 고칠 때 확인할 테스트: tests/foodsafety.test.ts의 "적용된 검수를 되돌리거나 덮는 경우".
 */
export function mergeDuplicate(id: string, barcode: string, rekey = false): string {
  const [i, b] = [literal(id), literal(barcode)];
  const other = `barcode = ${b} AND id <> ${i}`;
  // SET의 오른쪽은 모두 바꾸기 전 값으로 계산되므로 문장 안의 순서는 결과에 영향을 주지 않는다.
  const from = (column: string) => `(SELECT ${column} FROM products WHERE id = ${i})`;
  // 두 행이 서로 다른 바코드를 주장하는 경우에만 걸린다. 이 ID의 행에 이 바코드를 넣으려다 반드시 UNIQUE 오류가 난다.
  const conflict = `UPDATE products SET barcode = ${b} WHERE id = ${i} AND barcode IS NOT NULL AND barcode <> ${b} AND EXISTS (SELECT 1 FROM products WHERE ${other});`;
  // 남은 행의 ID가 다른 내장 상품의 것이면 '우유 있음'만 남기고 '우유 없음' 검수는 비운다.
  const foreign = PRODUCTS.filter((p) => p.id !== id).map((p) => literal(p.id)).join(', ');
  const unlessForeign = (column: string) => `CASE WHEN milk_on_label = 1 OR id NOT IN (${foreign}) THEN ${column} END`;
  // 다른 내장 상품의 ID를 가진 행이 '우유 있음'이면 ID를 바꾸지 않고 일부러 NOT NULL 오류로 멈춘다. 서버는 그 우유 있음을
  // 두 내장 상품 모두에 전하는데(twins.ts), ID를 바꾸면 원래 ID의 상품이 그것을 잃는다(독립 리뷰 17-2). 대처는 docs/operations.md.
  // 우유 있음을 옮기는 문장보다 앞에 둔다. 뒤에 두면 이 ID의 바코드 없는 행에서 옮겨 온 우유 있음까지 A의 것으로 보고
  // 필요 없이 파일 전체를 멈춘다(독립 리뷰 18-2). ID가 바뀌는 조건은 "바코드가 있는 이 ID의 행이 없음"과 같다:
  // 바코드가 없는 이 ID의 행은 아래 DELETE가 지우고, 다른 바코드를 가진 행이면 conflict가 먼저 멈춘다.
  const guard = rekey ? [`UPDATE products SET name = NULL WHERE ${other} AND milk_on_label = 1 AND id IN (${foreign}) AND NOT EXISTS (SELECT 1 FROM products WHERE id = ${i} AND barcode IS NOT NULL);`] : [];
  const statements = [
    conflict,
    ...guard,
    `UPDATE products SET verified_on = CASE WHEN milk_on_label = 1 THEN nullif(max(coalesce(verified_on, ''), coalesce(${from('verified_on')}, '')), '') ELSE ${from('verified_on')} END, updated_at = max(updated_at, ${from('updated_at')}), milk_on_label = 1 WHERE ${other} AND EXISTS (SELECT 1 FROM products WHERE id = ${i} AND barcode IS NULL AND milk_on_label = 1);`,
    `DELETE FROM products WHERE id = ${i} AND barcode IS NULL AND EXISTS (SELECT 1 FROM products WHERE ${other});`,
  ];
  if (rekey) statements.push(`UPDATE products SET id = ${i}, milk_on_label = ${unlessForeign('milk_on_label')}, verified_on = ${unlessForeign('verified_on')} WHERE ${other} AND NOT EXISTS (SELECT 1 FROM products WHERE id = ${i});`);
  return statements.join('\n');
}

/**
 * 우유 있음이 붙은 바코드를 덮지 않게 한다. mergeDuplicate 뒤, INSERT 앞에 붙여 쓴다.
 *
 * INSERT는 같은 ID의 행을 고치면서 바코드도 바꾼다. 그 행의 '우유 있음'은 원래 바코드의 포장지를 본 것이라,
 * 바코드가 바뀌면 원래 바코드를 비췄을 때 우유 있음을 찾지 못한다. 그래서 일부러 NOT NULL 오류를 내어 멈춘다(대처는 docs/operations.md).
 * INSERT가 아무것도 바꾸지 않을 때는 멈추지 않아야 한다. 멈추면 같은 파일의 다른 상품까지 적용되지 않는다(독립 리뷰 15-4).
 * 그래서 조건을 INSERT의 조건과 똑같이 맞춘다: sameDay는 INSERT가 같은 날짜도 덮을 때(우유 있음 검수)만 true로 하고,
 * INSERT가 우유 있음인 행을 바꾸지 않는 검수(review.ts의 keepMilk)에는 이 문장을 붙이지 않는다.
 * 고칠 때 확인할 테스트: tests/foodsafety.test.ts의 "우유 있음이 붙은 바코드를 덮지 않고 멈춘다".
 */
export const guardMilkBarcode = (id: string, barcode: string | null, date: string, sameDay = false): string =>
  `UPDATE products SET name = NULL WHERE id = ${literal(id)} AND milk_on_label = 1 AND barcode IS NOT NULL AND barcode IS NOT ${literal(barcode)} AND updated_at ${sameDay ? '<=' : '<'} ${literal(date)};`;

function insert(table: string, rows: readonly object[], keepNewer = false): string {
  return rows
    .map((row) => {
      const entries = Object.entries(row).sort(([a], [b]) => a.localeCompare(b));
      const columns = entries.map(([k]) => snake(k));
      const values = entries.map(([, v]) => literal(v)).join(', ');
      if (!keepNewer) return `INSERT OR REPLACE INTO ${table} (${columns.join(', ')}) VALUES (${values});`;
      // ID나 바코드 중 하나라도 같으면 같은 상품으로 본다. 둘이 서로 다른 행을 가리키면 mergeDuplicate가 먼저 시드 ID의 한 행으로 정리한다.
      // 이미 검수한 상품을 시드가 되돌리지 않도록 날짜가 더 새로울 때만 바꾼다.
      // 사람이 확인한 '우유 있음'은 시드가 지우지 못한다. '우유 없음' 검수는 시드 내용이 바뀌면 다시 확인해야 하므로 비운다.
      const keepMilk: Record<string, string> = {
        milk_on_label: `CASE WHEN ${table}.milk_on_label = 1 THEN 1 ELSE excluded.milk_on_label END`,
        verified_on: `CASE WHEN ${table}.milk_on_label = 1 THEN ${table}.verified_on ELSE excluded.verified_on END`,
        // 남기는 우유 있음 행의 날짜는 그 검수일보다 낮추지 않는다. 낮으면 그보다 오래된 "유제품이 빠졌다" 검수가
        // 날짜 비교를 통과해 우유 있음을 덮는다(독립 리뷰 18-1, 복구 절차가 2000-01-01로 만든 행에서 생김).
        // 형식이 틀리거나 미래인 검수일은 쓰지 않는다. 문자열 비교에서 어떤 날짜보다도 커져, 그 뒤로 시드와 검수가 이 행을
        // 고치지 못하는데 알려 주는 것이 없다(독립 리뷰 19-3). 그런 검수일은 scripts/ops-report.sh가 같은 조건으로 알린다.
        updated_at: `CASE WHEN ${table}.milk_on_label = 1 AND ${table}.verified_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND ${table}.verified_on <= date('now', '+1 day') THEN max(excluded.updated_at, ${table}.verified_on) ELSE excluded.updated_at END`,
      };
      const updates = columns.filter((c) => c !== 'id').map((c) => `${c} = ${keepMilk[c] ?? `excluded.${c}`}`).join(', ');
      const { id, barcode, updatedAt } = row as { id: string; barcode: string | null; updatedAt: string };
      const merge = barcode ? `${mergeDuplicate(id, barcode, true)}\n` : '';
      return `${merge}${guardMilkBarcode(id, barcode, updatedAt)}\nINSERT INTO ${table} (${columns.join(', ')}) VALUES (${values}) ON CONFLICT (id) DO UPDATE SET ${updates} WHERE excluded.updated_at > ${table}.updated_at ON CONFLICT (barcode) DO UPDATE SET ${updates} WHERE excluded.updated_at > ${table}.updated_at;`;
    })
    .join('\n');
}

export const buildSeedSql = () =>
  `-- npm run seed:generate 로 생성됩니다. 직접 수정하지 마세요.\n${insert('products', PRODUCTS, true)}\n${insert('franchise_menus', FRANCHISE_MENUS)}\n`;
