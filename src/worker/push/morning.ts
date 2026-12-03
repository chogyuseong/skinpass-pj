/**
 * 아침 체크인 알림 보내기. Cron Trigger가 10분마다 부른다(wrangler.toml의 triggers, index.ts의 scheduled).
 *
 * - 한국 시각으로 지금 시각(hour)을 고른 구독 중 오늘 보내지 않은 것에만 보낸다. 같은 시각에 두 번 불려도 한 번만 간다.
 * - 알림에는 내용이 없다. 문구는 서비스 워커(scripts/serviceWorkerPlugin.ts의 PUSH_WORKER_SOURCE)가 정한다.
 * - 받는 서비스가 404·410으로 답하면 구독이 없어진 것이라 지운다. 그 밖의 실패는 남겨 두고 다음 날 다시 보낸다.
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

export async function sendMorningReminders(env: Env, now = new Date()): Promise<void> {
  const { DB, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = env;
  if (!DB || !VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT) return;
  const hour = new Date(now.getTime() + 9 * 3_600_000).getUTCHours();
  const today = todayInKorea(now);
  const { results } = await DB.prepare(
    'SELECT endpoint FROM push_subscriptions WHERE hour = ?1 AND (last_sent_on IS NULL OR last_sent_on <> ?2) LIMIT ' + BATCH,
  ).bind(hour, today).all<{ endpoint: string }>();
  for (const { endpoint } of results) {
    if (!isAllowedPushEndpoint(endpoint)) {
      await DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?1').bind(endpoint).run();
      continue;
    }
    try {
      const authorization = await vapidAuthorization(endpoint, { publicKey: VAPID_PUBLIC_KEY, privateKey: VAPID_PRIVATE_KEY, subject: VAPID_SUBJECT }, now);
      // TTL: 받는 기기가 꺼져 있어도 3시간 안에 켜지면 전한다. 그 뒤의 "아침" 알림은 의미가 없다.
      const res = await fetch(endpoint, { method: 'POST', headers: { authorization, ttl: '10800', urgency: 'normal' } });
      if (res.status === 404 || res.status === 410) await DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?1').bind(endpoint).run();
      else if (res.ok) await DB.prepare('UPDATE push_subscriptions SET last_sent_on = ?2 WHERE endpoint = ?1').bind(endpoint, today).run();
    } catch (error) {
      // 한 구독의 실패가 나머지를 막지 않게 한다.
      console.error(error);
    }
  }
}
