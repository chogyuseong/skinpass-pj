import { createHash, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { dirname } from 'node:path';
import { z } from 'zod';
import { PRODUCTS } from '../../src/shared/data/seedData.ts';
import { buildUpdateSql, reviewItemSchema, type ReviewItem } from './review.ts';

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
export function createReviewServer(file: string, token: string): Server {
  const load = () => {
    const raw = existsSync(file) ? readFileSync(file, 'utf8') : '[]';
    return { items: z.array(reviewItemSchema).parse(JSON.parse(raw)), revision: digest(raw).toString('hex') };
  };
  const store = (items: ReviewItem[]) => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, `${JSON.stringify(items, null, 2)}\n`);
    renameSync(`${file}.tmp`, file);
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
        if (!same(url.searchParams.get('token') ?? '', token)) return reply(403, { errors: ['터미널에 표시된 주소로 열어 주세요.'] });
        res.writeHead(200, {
          'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
          'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'",
        });
        return void res.end(readFileSync(new URL('./review.html', import.meta.url)));
      }
      if (!same(String(req.headers['x-review-token'] ?? ''), token)) return reply(403, { errors: ['허용되지 않은 접근입니다.'] });
      if (url.pathname !== '/items') return reply(404, { errors: ['없는 주소입니다.'] });
      if (req.method === 'GET') return reply(200, load());
      if (req.method !== 'POST') return reply(405, { errors: ['지원하지 않는 요청입니다.'] });
      const body = await readBody(req);
      if (body === null) return reply(413, { errors: ['내용이 너무 깁니다.'] });
      const { items, revision } = load();
      let json: unknown = null;
      try { json = JSON.parse(body); } catch { /* 아래에서 400으로 처리한다 */ }
      const parsed = z.object({ item: reviewItemSchema, revision: z.string() }).safeParse(json);
      if (!parsed.success) return reply(400, { errors: ['입력 형식을 확인해 주세요.'] });
      if (parsed.data.revision !== revision) return reply(409, { errors: ['다른 곳에서 목록이 바뀌었습니다. 새로고침한 뒤 다시 저장해 주세요.'] });
      const { errors } = buildUpdateSql([parsed.data.item], PRODUCTS);
      if (errors.length > 0) return reply(422, { errors });
      store([...items.filter((i) => i.barcode !== parsed.data.item.barcode), parsed.data.item]);
      reply(200, load());
    };
    handle().catch(() => reply(500, { errors: ['검수 목록 파일을 읽거나 쓰지 못했습니다. 파일 내용을 확인해 주세요.'] }));
  });
}
