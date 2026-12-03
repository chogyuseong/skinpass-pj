/**
 * 아침 체크인 알림 보내기. Cron Trigger가 10분마다 부른다(wrangler.toml의 triggers, index.ts의 scheduled).
 *
 * - 한국 시각으로 지금 시각(hour)을 고른 구독 중 오늘 보내 보지 않은 것에만 보낸다(last_attempt_on). 같은 시각에 두 번 불려도 한 번만 간다.
 *   보내기 전에 시도한 날을 적으므로, 실패한 구독이 같은 시각의 다음 실행을 막지 않는다(독립 리뷰 21-1).
 * - 404·410이 아닌 실패(400, 403, 429, 5xx, 시간 초과)는 fail_count를 올리고, MAX_FAILS일 연속 실패하면 지운다. 성공하면 0으로 되돌린다.
 * - 알림에는 내용이 없다. 문구는 서비스 워커(scripts/serviceWorkerPlugin.ts의 PUSH_WORKER_SOURCE)가 정한다.
 * - 받는 서비스가 404·410으로 답하면 구독이 없어진 것이라 바로 지운다.
 * - 리다이렉트를 따라가지 않는다(허용한 주소에서 다른 곳으로 보내지지 않게). 응답은 10초까지 기다린다.
 * - 보낼 주소는 알려진 푸시 서비스로만 제한한다. 아무 주소나 받으면 이 서버가 남의 서버로 요청을 보내는 데 쓰일 수 있다.
 * 확인할 테스트: tests/push.test.ts
 */

import { todayInKorea } from '../../shared/engine/dairyVerdict.ts';
import type { Env } from '../env.ts';
import { vapidAuthorization } from './vapid.ts';

const EXACT_HOSTS = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'];
const HOST_SUFFIXES = ['.notify.windows.com', '.push.apple.com'];

export function isAllowedPushEndpoint(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false;
  return EXACT_HOSTS.includes(url.hostname) || HOST_SUFFIXES.some((suffix) => url.hostname.endsWith(suffix));
}

/**
 * 한 번 실행에서 보내는 최대 개수. 무료 요금제는 한 번 실행에 바깥 요청이 50개까지라 넘지 않게 둔다.
 * 남은 것은 같은 시각 안의 다음 실행(10분 뒤)이 이어 보낸다. 한 시각에 6번 돌아 240개까지 보낸다.
 * 구독이 이보다 많아지면 BATCH를 올리거나(유료 요금제) 실행 간격을 줄인다.
 */
export const BATCH = 40;
/** 이만큼 연속으로 실패한 구독은 지운다(하루에 한 번 시도하므로 날 수와 같다). */
export const MAX_FAILS = 3;

export async function sendMorningReminders(env: Env, now = new Date()): Promise<void> {
  const { DB, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = env;
  if (!DB || !VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT) return;
  const hour = new Date(now.getTime() + 9 * 3_600_000).getUTCHours();
  const today = todayInKorea(now);
  const { results } = await DB.prepare(
    'SELECT endpoint, fail_count FROM push_subscriptions WHERE hour = ?1 AND (last_attempt_on IS NULL OR last_attempt_on <> ?2) ORDER BY created_on, endpoint LIMIT ' + BATCH,
  ).bind(hour, today).all<{ endpoint: string; fail_count: number }>();
  const remove = (endpoint: string) => DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?1').bind(endpoint).run();
  for (const { endpoint, fail_count } of results) {
    if (!isAllowedPushEndpoint(endpoint)) {
      await remove(endpoint);
      continue;
    }
    // 먼저 시도한 날을 적는다. 실패해도 오늘 다시 뽑히지 않아 다른 구독의 차례를 막지 않는다.
    await DB.prepare('UPDATE push_subscriptions SET last_attempt_on = ?2 WHERE endpoint = ?1').bind(endpoint, today).run();
    let status = 0;
    try {
      const authorization = await vapidAuthorization(endpoint, { publicKey: VAPID_PUBLIC_KEY, privateKey: VAPID_PRIVATE_KEY, subject: VAPID_SUBJECT }, now);
      // TTL: 받는 기기가 꺼져 있어도 3시간 안에 켜지면 전한다. 그 뒤의 "아침" 알림은 의미가 없다.
      // 본문은 길이 0으로 명시한다(길이가 없으면 411로 답하는 서비스가 있다).
      const res = await fetch(endpoint, { method: 'POST', body: '', redirect: 'manual', signal: AbortSignal.timeout(10_000), headers: { authorization, ttl: '10800', urgency: 'normal' } });
      status = res.status;
    } catch (error) {
      // 한 구독의 실패가 나머지를 막지 않게 한다.
      console.error(error);
    }
    if (status === 404 || status === 410) await remove(endpoint);
    else if (status >= 200 && status < 300) await DB.prepare('UPDATE push_subscriptions SET last_sent_on = ?2, fail_count = 0 WHERE endpoint = ?1').bind(endpoint, today).run();
    else if (fail_count + 1 >= MAX_FAILS) await remove(endpoint);
    else await DB.prepare('UPDATE push_subscriptions SET fail_count = fail_count + 1 WHERE endpoint = ?1').bind(endpoint).run();
  }
}
