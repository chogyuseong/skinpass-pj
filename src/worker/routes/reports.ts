/**
 * "포장지와 달라요" 신고 API. 신고되면 다시 검수할 때까지 '우유 표시 없음'을 거둔다(repository/d1.ts가 읽을 때 적용).
 * 잘못된 신고가 와도 '확인되지 않음'이 될 뿐이라 안전한 방향이며, '우유 있음'은 신고로 바뀌지 않는다.
 */

import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { isEan, normalizeBarcode } from '../../shared/engine/barcode.ts';
import { todayInKorea } from '../../shared/engine/dairyVerdict.ts';
import type { Env } from '../env.ts';
import { isForeignOrigin, isLimited } from '../security.ts';

const schema = z.object({ barcode: z.string().max(14) });

export const reports = new Hono<{ Bindings: Env }>()
  .use(bodyLimit({ maxSize: 1000, onError: (c) => c.json({ message: '요청을 다시 확인해 주세요.' }, 413) }))
  .post('/', async (c) => {
    if (isForeignOrigin(c)) return c.json({ message: '허용되지 않은 요청입니다.' }, 403);
    const body = schema.safeParse(await c.req.json().catch(() => null));
    const barcode = body.success ? normalizeBarcode(body.data.barcode) : '';
    if (!isEan(barcode)) return c.json({ message: '바코드 숫자를 다시 확인해 주세요.' }, 400);
    if (await isLimited(c, c.env.REQUEST_LIMITER)) return c.json({ message: '신고가 많았습니다. 1분 뒤에 다시 시도해 주세요.' }, 429);
    const unavailable = () => c.json({ message: '지금은 신고를 받을 수 없습니다.' }, 503);
    if (!c.env.DB) return unavailable();
    try {
      // 등록된 상품만 받는다. 표의 크기가 상품 수를 넘지 않는다.
      const saved = await c.env.DB.prepare(
        `INSERT INTO label_reports (barcode, report_count, first_reported_on, last_reported_on)
         SELECT ?1, 1, ?2, ?2 WHERE EXISTS (SELECT 1 FROM products WHERE barcode = ?1)
         ON CONFLICT (barcode) DO UPDATE SET report_count = report_count + 1, last_reported_on = ?2`,
      ).bind(barcode, todayInKorea()).run();
      return saved.meta.changes === 0 ? c.json({ message: '등록되지 않은 상품입니다.' }, 404) : c.json({ ok: true });
    } catch (error) {
      if (error instanceof Error && error.message.includes('no such table')) return unavailable();
      throw error;
    }
  });
