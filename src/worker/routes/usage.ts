/**
 * 사용 횟수를 날짜별로 모으는 API. 보내는 쪽은 client/lib/usage.ts다.
 * 이름은 정해진 목록(shared/usage/events.ts)만 받으므로 하루에 생기는 행은 그 개수를 넘지 않는다.
 */

import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { USAGE_EVENTS } from '../../shared/usage/events.ts';
import type { Env } from '../env.ts';
import { isForeignOrigin, isLimited } from '../security.ts';

const schema = z.object({ name: z.enum(USAGE_EVENTS) });

// 한국 날짜(UTC+9). 앱의 "하루 한 번 열었음"이 한국 날짜로 나뉘므로 같은 기준으로 묶는다(독립 리뷰 22-2).
export const koreaDay = (now = new Date()) => new Date(now.getTime() + 9 * 3_600_000).toISOString().slice(0, 10);

/** 날짜와 이름별 횟수만 남긴다. IP, 브라우저 정보, 기기 구분 값은 저장하지 않는다. */
export const usage = new Hono<{ Bindings: Env }>()
  .use(bodyLimit({ maxSize: 200, onError: (c) => c.json({ message: '요청을 다시 확인해 주세요.' }, 413) }))
  .post('/', async (c) => {
    if (isForeignOrigin(c)) return c.json({ message: '허용되지 않은 요청입니다.' }, 403);
    const body = schema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ message: '요청을 다시 확인해 주세요.' }, 400);
    // 등록 요청과 한도를 나눠 쓰지 않도록 따로 둔다. 집계 때문에 등록 요청이 막히면 안 된다.
    if (await isLimited(c, c.env.USAGE_LIMITER)) return c.json({ message: '잠시 후 다시 시도해 주세요.' }, 429);
    try {
      await c.env.DB?.prepare(
        `INSERT INTO usage_events (day, name, event_count) VALUES (?1, ?2, 1)
         ON CONFLICT (day, name) DO UPDATE SET event_count = event_count + 1`,
      ).bind(koreaDay(), body.data.name).run();
    } catch (error) {
      // 표를 만들기 전의 D1에서도 앱이 멈추지 않게 한다.
      if (!(error instanceof Error && error.message.includes('no such table'))) throw error;
    }
    return c.body(null, 204);
  });
