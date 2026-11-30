/**
 * 바코드 목록을 읽어 검수 대기 목록에 추가한다. 이미 있는 항목은 건드리지 않는다.
 */

import { readFileSync } from 'node:fs';
import { collectCandidate, createClient, isEan } from './client.ts';
import { appendItem, readPending } from './pending.ts';

// 사용법: FOODSAFETY_API_KEY=... npm run data:collect -- 바코드목록.txt
const apiKey = process.env.FOODSAFETY_API_KEY;
const [listFile] = process.argv.slice(2);
if (!apiKey || !listFile) {
  console.error('FOODSAFETY_API_KEY 환경변수와 바코드 목록 파일이 필요합니다.');
  process.exit(1);
}
const OUT = 'data/review/pending.json';
const codes = [...new Set(readFileSync(listFile, 'utf8').split(/\s+/).filter(Boolean))];
const api = createClient(apiKey);
for (const code of codes) {
  if (!isEan(code)) { console.warn(`${code}: 올바른 바코드가 아닙니다.`); continue; }
  if (readPending(OUT).some((i) => i.barcode === code)) { console.log(`${code}: 이미 검수 목록에 있습니다.`); continue; }
  const item = await collectCandidate(api, code);
  if (!item) { console.warn(`${code}: 등록된 정보가 없습니다.`); continue; }
  if (!appendItem(OUT, item)) continue;
  console.log(`${code}: ${item.name}${item.warnings.map((w) => `\n  - ${w}`).join('')}`);
  await new Promise((r) => setTimeout(r, 300));
}
