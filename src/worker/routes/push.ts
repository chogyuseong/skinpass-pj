/**
 * 아침 체크인 알림의 구독 API.
 *
 * 저장하는 것은 푸시 주소(endpoint)와 받을 시각(hour), 만든 날, 마지막으로 보낸 날뿐이다. 알림에 내용을 싣지 않아 암호화 키(p256dh, auth)는 받지 않는다.
 * 개인정보 안내(client/components/profile/PrivacySheet.tsx)와 docs/legal/privacy-draft.md에 적혀 있다. 바꾸면 함께 고친다.
 * 확인할 테스트: tests/push.test.ts의 "구독 API"
 */

import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import type { Env } from '../env.ts';
import { BATCH, isAllowedPushEndpoint } from '../push/morning.ts';
import { isForeignOrigin, isLimited } from '../security.ts';

/** 고를 수 있는 시각(한국 시각). 앱의 선택지(client/lib/push.ts의 REMINDER_HOURS)와 같아야 한다. */
export const MIN_HOUR = 5;
export const MAX_HOUR = 11;
/**
 * 한 시각에 받는 구독의 최대 개수. 그 시각에 보낼 수 있는 만큼(10분마다 BATCH개, 6번)이다.
 * 표 전체가 아니라 그 시각의 행만(시각 인덱스로) 세므로 요청 하나가 읽는 행이 이 수를 넘지 않는다(독립 리뷰 21-2).
 * 7개 시각을 모두 채워도 1,680행이라 DB가 커지지 않는다.
 */
export const MAX_PER_HOUR = BATCH * 6;

const endpoint = z.string().max(1000).refine(isAllowedPushEndpoint);
const subscribeSchema = z.object({ endpoint, hour: z.number().int().min(MIN_HOUR).max(MAX_HOUR) });
const unsubscribeSchema = z.object({ endpoint });

export const push = new Hono<{ Bindings: Env }>()
  .get('/key', (c) => (c.env.VAPID_PUBLIC_KEY ? c.json({ publicKey: c.env.VAPID_PUBLIC_KEY }) : c.json({ message: '지금은 알림을 쓸 수 없습니다.' }, 503)))
  .use(bodyLimit({ maxSize: 2000, onError: (c) => c.json({ message: '요청을 다시 확인해 주세요.' }, 413) }))
  .post('/', async (c) => {
    if (isForeignOrigin(c)) return c.json({ message: '허용되지 않은 요청입니다.' }, 403);
    const body = subscribeSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ message: '알림 설정을 다시 확인해 주세요.' }, 400);
    if (await isLimited(c, c.env.REQUEST_LIMITER)) return c.json({ message: '요청이 많았습니다. 1분 뒤에 다시 시도해 주세요.' }, 429);
    if (!c.env.DB) return c.json({ message: '지금은 알림을 쓸 수 없습니다.' }, 503);
    const today = new Date().toISOString().slice(0, 10);
    const saved = await c.env.DB.prepare(
      `INSERT INTO push_subscriptions (endpoint, hour, created_on, last_sent_on)
       SELECT ?1, ?2, ?3, NULL
       WHERE EXISTS (SELECT 1 FROM push_subscriptions WHERE endpoint = ?1)
          OR (SELECT count(*) FROM push_subscriptions WHERE hour = ?2) < ${MAX_PER_HOUR}
       ON CONFLICT (endpoint) DO UPDATE SET hour = ?2`,
    ).bind(body.data.endpoint, body.data.hour, today).run();
    if (saved.meta.changes === 0) return c.json({ message: '이 시각은 알림 신청이 가득 찼습니다. 다른 시각을 골라 주세요.' }, 503);
    return c.json({ ok: true });
  })
  .post('/unsubscribe', async (c) => {
    if (isForeignOrigin(c)) return c.json({ message: '허용되지 않은 요청입니다.' }, 403);
    const body = unsubscribeSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ message: '요청을 다시 확인해 주세요.' }, 400);
    if (await isLimited(c, c.env.REQUEST_LIMITER)) return c.json({ message: '요청이 많았습니다. 1분 뒤에 다시 시도해 주세요.' }, 429);
    if (!c.env.DB) return c.json({ message: '지금은 알림을 쓸 수 없습니다.' }, 503);
    await c.env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?1').bind(body.data.endpoint).run();
    return c.json({ ok: true });
  });
