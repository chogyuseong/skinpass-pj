import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { collectCandidate, createClient, isEan } from './client.ts';
import type { ReviewItem } from './review.ts';

// 사용법: FOODSAFETY_API_KEY=... npm run data:collect -- 바코드목록.txt
const apiKey = process.env.FOODSAFETY_API_KEY;
const [listFile] = process.argv.slice(2);
if (!apiKey || !listFile) {
  console.error('FOODSAFETY_API_KEY 환경변수와 바코드 목록 파일이 필요합니다.');
  process.exit(1);
}
const OUT = 'data/review/pending.json';
// 사람이 채운 검수 내용을 지우지 않도록 기존 항목에 이어 붙인다.
const items: ReviewItem[] = existsSync(OUT) ? (JSON.parse(readFileSync(OUT, 'utf8')) as ReviewItem[]) : [];
const codes = [...new Set(readFileSync(listFile, 'utf8').split(/\s+/).filter(Boolean))];
const api = createClient(apiKey);
mkdirSync('data/review', { recursive: true });
for (const code of codes) {
  if (!isEan(code)) { console.warn(`${code}: 올바른 바코드가 아닙니다.`); continue; }
  if (items.some((i) => i.barcode === code)) { console.log(`${code}: 이미 검수 목록에 있습니다.`); continue; }
  const item = await collectCandidate(api, code);
  if (!item) { console.warn(`${code}: 등록된 정보가 없습니다.`); continue; }
  items.push(item);
  writeFileSync(OUT, `${JSON.stringify(items, null, 2)}\n`);
  console.log(`${code}: ${item.name}${item.warnings.map((w) => `\n  - ${w}`).join('')}`);
  await new Promise((r) => setTimeout(r, 300));
}
