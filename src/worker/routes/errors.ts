/**
 * 화면 오류의 횟수를 모으는 API. 보내는 쪽은 client/lib/errorReport.ts다.
 * 2026-12-10부터 via·kind·tab·version을 함께 받는다(db/migrations/2026-12-10-error-context.sql).
 * 예전 화면(캐시된 앱)은 name과 source만 보내므로 나머지는 없으면 unknown으로 저장한다.
 */

import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import type { Env } from '../env.ts';
import { isForeignOrigin, isLimited } from '../security.ts';

// 하루에 저장할 오류 종류의 최대 개수
const MAX_PER_DAY = 500;
const unknown = <T extends z.ZodType>(s: T) => s.optional().transform((v) => v ?? 'unknown');
const schema = z.object({
  name: z.string().regex(/^[A-Za-z]{1,40}$/),
  source: z.string().regex(/^(?:unknown|[\w.-]{1,50}\.js:\d{1,7}:\d{1,7})$/),
  via: unknown(z.enum(['error', 'rejection', 'render', 'unknown'])),
  kind: unknown(z.enum(['Error', 'event', 'string', 'number', 'object', 'null', 'undefined', 'other', 'unknown'])),
  tab: unknown(z.enum(['home', 'scan', 'dining', 'log', 'profile', 'unknown'])),
  version: unknown(z.string().regex(/^(?:unknown|[\w.-]{1,50}\.js)$/)),
});

/** 화면 오류를 날짜별 횟수로만 모은다. 메시지, 주소, IP, 브라우저 정보는 저장하지 않는다. */
export const errors = new Hono<{ Bindings: Env }>()
  .use(bodyLimit({ maxSize: 1000, onError: (c) => c.json({ message: '요청을 다시 확인해 주세요.' }, 413) }))
  .post('/', async (c) => {
    if (isForeignOrigin(c)) return c.json({ message: '허용되지 않은 요청입니다.' }, 403);
    const body = schema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ message: '요청을 다시 확인해 주세요.' }, 400);
    if (await isLimited(c, c.env.REQUEST_LIMITER)) return c.json({ message: '잠시 후 다시 시도해 주세요.' }, 429);
    const { name, source, via, kind, tab, version } = body.data;
    try {
      await c.env.DB?.prepare(
        `INSERT INTO error_events (day, name, source, via, kind, tab, version, event_count)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, 1
         WHERE EXISTS (SELECT 1 FROM error_events WHERE day = ?1 AND name = ?2 AND source = ?3 AND via = ?4 AND kind = ?5 AND tab = ?6 AND version = ?7)
            OR (SELECT count(*) FROM error_events WHERE day = ?1) < ${MAX_PER_DAY}
         ON CONFLICT (day, name, source, via, kind, tab, version) DO UPDATE SET event_count = event_count + 1`,
      ).bind(new Date().toISOString().slice(0, 10), name, source, via, kind, tab, version).run();
    } catch (error) {
      if (!(error instanceof Error && error.message.includes('no such table'))) throw error;
    }
    return c.body(null, 204);
  });
