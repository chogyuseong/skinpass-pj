/**
 * 검수한 항목을 db/updates/의 SQL 파일로 만든다.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { PRODUCTS } from '../../src/shared/data/seedData.ts';
import { buildUpdateSql, reviewItemSchema } from './review.ts';

// 사용법: npm run data:apply  (SQL 파일만 만들고 D1에는 적용하지 않는다)
const items = z.array(reviewItemSchema).parse(JSON.parse(readFileSync('data/review/pending.json', 'utf8')));
const { sql, checkSql, errors, skipped, warnings } = buildUpdateSql(items, PRODUCTS);
if (errors.length > 0) {
  console.error(errors.join('\n'));
  process.exit(1);
}
// 적용해도 D1이 바뀌지 않을 수 있는 항목이다. 파일은 만들되 눈에 띄게 알린다.
if (warnings.length > 0) console.warn(`확인 필요:\n${warnings.join('\n')}`);
if (skipped.length > 0) console.log(`검수 전이라 제외: ${skipped.length}개`);
if (!sql) {
  console.log('적용할 항목이 없습니다.');
} else {
  mkdirSync('db/updates', { recursive: true });
  // 파일 이름은 실행 순서대로 정렬되게 붙인다(1 본문, 2 확인).
  const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
  const file = `db/updates/${stamp}-1.sql`;
  writeFileSync(file, sql);
  // 어느 D1에 적용되는지는 <DB> 이름이 정한다. --env는 그 환경의 설정을 읽게 할 뿐이라 여기서는 적지 않는다(필요하면 붙인다).
  console.log(`${file}을 만들었습니다. 내용을 확인한 뒤 아래 순서로 적용하세요(<DB>를 적용할 D1 이름으로 바꿉니다. 스테이징은 skinpass-staging).`);
  console.log(`  npx wrangler d1 execute <DB> --remote --file=${file}`);
  // '우유 있음' 검수가 실제로 반영됐는지 보는 조회. 본문을 적용한 뒤에 실행한다.
  if (checkSql) {
    const checkFile = `db/updates/${stamp}-2-check.sql`;
    writeFileSync(checkFile, checkSql);
    // --json을 붙여야 결과가 비어 있을 때도 "results": []가 보인다(붙이지 않으면 아무것도 나오지 않아 확인했는지 알기 어렵다).
    console.log(`  npx wrangler d1 execute <DB> --remote --json --command "$(cat ${checkFile})"`);
    console.log('두 번째 명령의 "results"가 [](비어 있음)여야 정상입니다. 바코드가 나오면 그 상품의 우유 있음 검수가 반영되지 않은 것입니다(docs/operations.md).');
  }
}
