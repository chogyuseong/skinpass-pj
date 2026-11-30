/**
 * 서버(Cloudflare Worker)의 시작점. 주소와 처리 파일을 연결한다.
 *
 * API를 추가하려면 routes/에 파일을 만들고 아래에 app.route로 연결한다.
 * 쓰기 요청이면 security.ts의 출처 검사와 호출 제한, bodyLimit을 함께 넣는다.
 */

import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import type { Env } from './env.ts';
import { errors } from './routes/errors.ts';
import { franchises } from './routes/franchises.ts';
import { products } from './routes/products.ts';
import { reports } from './routes/reports.ts';
import { requests } from './routes/requests.ts';
import { scan } from './routes/scan.ts';

export type { Env } from './env.ts';

// 앱과 API는 같은 출처에서 제공하므로 CORS 허용 헤더를 내보내지 않는다.
const app = new Hono<{ Bindings: Env }>();
app.use(secureHeaders());
app.get('/api/health', (c) => c.json({ ok: true }));
app.route('/api/products', products);
app.route('/api/franchises', franchises);
app.route('/api/scan', scan);
app.route('/api/requests', requests);
app.route('/api/reports', reports);
app.route('/api/errors', errors);
app.notFound((c) => c.json({ message: '요청한 정보를 찾을 수 없습니다.' }, 404));
app.onError((error, c) => {
  console.error(error);
  return c.json({ message: '잠시 후 다시 시도해 주세요.' }, 500);
});

export default app;
