/**
 * 등록되지 않은 상품의 바코드 요청을 모으는 API.
 */

import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { isEan, normalizeBarcode } from '../../shared/engine/barcode.ts';
import type { Env } from '../env.ts';
import { isForeignOrigin, isLimited } from '../security.ts';

// 저장할 바코드의 최대 종류. 악의적인 요청으로 DB가 커지는 것을 막는다.
const MAX_ROWS = 20_000;
const schema = z.object({ barcode: z.string().max(14) });

/** 등록 요청. 바코드와 횟수, 날짜만 저장하고 누가 보냈는지는 남기지 않는다. */
export const requests = new Hono<{ Bindings: Env }>()
  .use(bodyLimit({ maxSize: 1000, onError: (c) => c.json({ message: '요청을 다시 확인해 주세요.' }, 413) }))
  .post('/', async (c) => {
    if (isForeignOrigin(c)) return c.json({ message: '허용되지 않은 요청입니다.' }, 403);
    const body = schema.safeParse(await c.req.json().catch(() => null));
    const barcode = body.success ? normalizeBarcode(body.data.barcode) : '';
    if (!isEan(barcode)) return c.json({ message: '바코드 숫자를 다시 확인해 주세요.' }, 400);
    if (await isLimited(c, c.env.REQUEST_LIMITER)) return c.json({ message: '요청이 많았습니다. 1분 뒤에 다시 시도해 주세요.' }, 429);
    const unavailable = () => c.json({ message: '지금은 등록 요청을 받을 수 없습니다.' }, 503);
    if (!c.env.DB) return unavailable();
    const today = new Date().toISOString().slice(0, 10);
    try {
      const saved = await c.env.DB.prepare(
        `INSERT INTO product_requests (barcode, request_count, first_requested_on, last_requested_on)
         SELECT ?1, 1, ?2, ?2
         WHERE EXISTS (SELECT 1 FROM product_requests WHERE barcode = ?1)
            OR (SELECT count(*) FROM product_requests) < ${MAX_ROWS}
         ON CONFLICT (barcode) DO UPDATE SET request_count = request_count + 1, last_requested_on = ?2`,
      ).bind(barcode, today).run();
      if (saved.meta.changes === 0) return unavailable();
    } catch (error) {
      if (error instanceof Error && error.message.includes('no such table')) return unavailable();
      throw error;
    }
    return c.json({ ok: true });
  });
