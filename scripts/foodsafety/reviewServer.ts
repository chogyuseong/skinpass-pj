/**
 * 검수 입력 화면의 서버. 127.0.0.1에서만 열리고 토큰, 호스트, 출처를 모두 확인한다.
 */

import { createHash, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { z } from 'zod';
import { todayInKorea } from '../../src/shared/engine/dairyVerdict.ts';
import { isEan } from '../../src/shared/engine/barcode.ts';
import { PRODUCTS } from '../../src/shared/data/seedData.ts';
import { writePending } from './pending.ts';
import { awaitsSecondCheck, buildUpdateSql, entryDifferences, reviewItemSchema, type ReviewItem } from './review.ts';

const MAX_BODY = 100_000;
const digest = (text: string) => createHash('sha256').update(text).digest();
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

function readBody(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size <= MAX_BODY) chunks.push(chunk);
    });
    req.on('end', () => resolve(size > MAX_BODY ? null : Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/** 내 컴퓨터에서만 쓰는 검수 입력 서버. 주소의 토큰을 아는 화면만 읽고 쓸 수 있다. */
export function createReviewServer(file: string, token: string, today: () => string = todayInKorea): Server {
  const load = () => {
    const raw = existsSync(file) ? readFileSync(file, 'utf8') : '[]';
    return { items: z.array(reviewItemSchema).parse(JSON.parse(raw)), revision: digest(raw).toString('hex') };
  };
  // 두 번째 확인에서 처음 적은 값을 보고 베끼지 않도록 화면에는 주지 않는다. 임시 저장한 내용은 다시 보여준다.
  const visible = () => {
    const { items, revision } = load();
    const blank = { labelIngredients: '', allergyStatement: '', crossContaminationText: '', milkOnLabel: null };
    return {
      revision,
      items: items.map((item) => ({
        ...item,
        ...(awaitsSecondCheck(item) && item.reviewedOn !== null ? blank : {}),
        firstCheck: item.firstCheck && { on: item.firstCheck.on, ...blank },
      })),
    };
  };
  return createServer((req, res) => {
    const reply = (status: number, body: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      res.end(JSON.stringify(body));
    };
    const handle = async () => {
      const host = req.headers.host ?? '';
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const { origin } = req.headers;
      if (!/^(?:127\.0\.0\.1|localhost):\d+$/.test(host) || (origin && origin !== `http://${host}`)) return reply(403, { errors: ['허용되지 않은 접근입니다.'] });
      if (req.method === 'GET' && url.pathname === '/') {
        // 화면에는 데이터가 없으므로 토큰 없이 연다(새로고침이 되도록). 데이터는 아래에서 토큰을 확인한 뒤에만 준다.
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
          'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'",
        });
        return void res.end(readFileSync(new URL('./review.html', import.meta.url)));
      }
      if (!same(String(req.headers['x-review-token'] ?? ''), token)) return reply(403, { errors: ['허용되지 않은 접근입니다.'] });
      if (url.pathname !== '/items') return reply(404, { errors: ['없는 주소입니다.'] });
      if (req.method === 'GET') return reply(200, visible());
      if (req.method !== 'POST') return reply(405, { errors: ['지원하지 않는 요청입니다.'] });
      const body = await readBody(req);
      if (body === null) return reply(413, { errors: ['내용이 너무 깁니다.'] });
      const { items, revision } = load();
      let json: unknown = null;
      try { json = JSON.parse(body); } catch { /* 아래에서 400으로 처리한다 */ }
      const parsed = z.object({ item: reviewItemSchema, revision: z.string(), action: z.enum(['draft', 'complete', 'restart']) }).safeParse(json);
      if (!parsed.success) return reply(400, { errors: ['입력 형식을 확인해 주세요.'] });
      if (parsed.data.revision !== revision) return reply(409, { errors: ['다른 곳에서 목록이 바뀌었습니다. 새로고침한 뒤 다시 저장해 주세요.'] });
      // 임시 저장은 내용 검사를 건너뛰지만, 잘못된 바코드는 나중에 고칠 수 없으므로 여기서 막는다.
      if (!isEan(parsed.data.item.barcode)) return reply(422, { errors: ['바코드 숫자를 다시 확인해 주세요.'] });
      const { action, item: entry } = parsed.data;
      const old = items.find((i) => i.barcode === entry.barcode);
      const pendingFirst = old && awaitsSecondCheck(old) ? old.firstCheck : null;
      // 날짜와 첫 번째 확인은 화면이 보낸 값을 쓰지 않고 서버가 정한다.
      // '우유 있음'으로 적어 둔 상품은 어떤 동작으로든 확인란 없이 다른 값으로 바꿀 수 없다(임시 저장을 거쳐 우회하는 것도 막는다).
      if (old?.milkOnLabel === true && entry.milkOnLabel !== true && !entry.confirmDairyRemoved) {
        return reply(422, { errors: ['우유가 있다고 확인했던 상품입니다. 유제품이 빠진 것이 맞다면 아래 확인란을 체크한 뒤 다시 저장하세요.'] });
      }
      // 확인란은 화면에서 미리 체크하지 않는다. 한 번 체크하면 그 검수(임시 저장, 첫 번째 확인, 처음부터 다시)가 끝날 때까지 이어진다.
      // 우유 있음으로 저장하면 풀린다. 두 번 확인해 끝난 검수의 체크는 다음 검수로 이어지지 않는다:
      // 이어지면 나중의 재검수가 아무도 체크하지 않았는데 D1의 '우유 있음'을 덮을 수 있다. 체크해 둔 상태는 화면에 안내로 보인다.
      const inProgress = old !== undefined && (old.reviewedOn === null || awaitsSecondCheck(old));
      const confirmDairyRemoved = entry.milkOnLabel !== true && (entry.confirmDairyRemoved || (inProgress && old.confirmDairyRemoved === true && old.milkOnLabel !== true));
      let next: ReviewItem = { ...entry, confirmDairyRemoved, reviewedOn: null, firstCheck: action === 'restart' ? null : pendingFirst };
      if (action === 'complete') {
        const on = today();
        if (entry.milkOnLabel !== false) {
          next = { ...next, reviewedOn: on, firstCheck: null };
        } else if (pendingFirst) {
          if (on <= pendingFirst.on) return reply(422, { errors: ['두 번째 확인은 다른 날 해 주세요. 같은 날 다시 적으면 같은 실수를 되풀이하기 쉽습니다.'] });
          const differences = entryDifferences(pendingFirst, entry);
          if (differences.length > 0) return reply(422, { errors: [`처음 적은 내용과 다릅니다: ${differences.join(', ')}. 포장지를 다시 보고, 처음이 틀렸다면 처음부터 다시 확인하세요.`] });
          next = { ...next, reviewedOn: on };
        } else {
          const { labelIngredients, allergyStatement, crossContaminationText, milkOnLabel } = entry;
          next = { ...next, reviewedOn: on, firstCheck: { on, labelIngredients, allergyStatement, crossContaminationText, milkOnLabel } };
        }
      }
      const { errors } = buildUpdateSql([next], PRODUCTS);
      if (errors.length > 0) return reply(422, { errors });
      writePending(file, [...items.filter((i) => i.barcode !== next.barcode), next]);
      reply(200, visible());
    };
    handle().catch(() => reply(500, { errors: ['검수 목록 파일을 읽거나 쓰지 못했습니다. 파일 내용을 확인해 주세요.'] }));
  });
}
