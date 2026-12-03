/**
 * 아침 체크인 푸시 알림(앱 쪽). 서버는 src/worker/routes/push.ts와 src/worker/push/morning.ts.
 *
 * - 서버에는 푸시 주소와 받을 시각만 보낸다. 고른 시각은 이 기기에도 남긴다(store의 reminderHour).
 * - iPhone은 홈 화면에 추가한 앱에서만 푸시를 받을 수 있어 먼저 설치를 안내한다(lib/install.ts).
 * - 서비스 워커는 배포한 앱에서만 등록된다(main.tsx). 개발 서버에서는 ready가 끝나지 않아 시간 제한을 둔다.
 * 확인할 테스트: tests/pushClient.test.tsx
 */

import { useSkinPassStore } from '../store/useSkinPassStore.ts';
import { fetchPushKey, removePushSubscription, savePushSubscription } from './api.ts';
import { isIos, isStandalone } from './install.ts';

/** 고를 수 있는 시각(한국 시각). 서버의 MIN_HOUR~MAX_HOUR(routes/push.ts) 안이어야 한다. */
export const REMINDER_HOURS = [7, 8, 9, 10] as const;

export type PushSupport = 'ok' | 'install-first' | 'unsupported';

export function pushSupport(): PushSupport {
  const ready = typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof window !== 'undefined' && 'PushManager' in window && 'Notification' in window;
  if (isIos() && !isStandalone()) return 'install-first';
  return ready ? 'ok' : 'unsupported';
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('앱을 다시 연 뒤 시도해 주세요.')), 5000));
  return Promise.race([navigator.serviceWorker.ready, timeout]);
}

const keyBytes = (base64url: string) => Uint8Array.from(atob(base64url.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

const sameKey = (a: ArrayBuffer | null | undefined, b: Uint8Array) => !!a && a.byteLength === b.byteLength && new Uint8Array(a).every((v, i) => v === b[i]);

/**
 * 지금 서버의 키로 만든 구독을 돌려준다. 다른 키로 만든 옛 구독은 끊고 새로 만든다.
 * 서버의 키를 바꾼 뒤 옛 구독을 그대로 쓰면 푸시 서비스가 계속 거절한다(독립 리뷰 21-3).
 */
async function currentSubscription(reg: ServiceWorkerRegistration): Promise<PushSubscription> {
  const key = keyBytes((await fetchPushKey()).publicKey);
  const existing = await reg.pushManager.getSubscription();
  if (existing && sameKey(existing.options?.applicationServerKey, key)) return existing;
  // 키를 알 수 없는 옛 구독(options가 없는 브라우저)은 그대로 쓴다. 키가 다른 것이 확실할 때만 끊는다.
  if (existing && !existing.options?.applicationServerKey) return existing;
  if (existing) await existing.unsubscribe().catch(() => false);
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

/** 알림을 허락받아 구독하고 서버에 시각을 저장한다. 실패하면 사용자에게 보여 줄 문구로 오류를 던진다. */
export async function enableReminder(hour: number): Promise<void> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('알림을 허용해야 받을 수 있습니다. 브라우저 설정에서 이 사이트의 알림을 허용해 주세요.');
  const subscription = await currentSubscription(await registration());
  await savePushSubscription(subscription.endpoint, hour);
  useSkinPassStore.getState().setReminderHour(hour);
}

/**
 * 앱을 열 때 알림 설정을 브라우저·서버와 맞춘다(독립 리뷰 21-4). App.tsx가 한 번 부른다.
 * - 허락을 거둬들였으면 꺼진 것으로 보여 준다.
 * - 구독이 없어졌거나 키가 바뀌었으면 새로 만들고, 서버에 다시 저장한다(서버가 404·410이나 연속 실패로 지운 구독을 되살린다).
 * 실패는 조용히 넘긴다. 사용자가 하던 일을 막지 않기 위해서다.
 */
export async function syncReminder(): Promise<void> {
  const hour = useSkinPassStore.getState().reminderHour;
  if (hour === null || pushSupport() !== 'ok') return;
  if (Notification.permission !== 'granted') {
    useSkinPassStore.getState().setReminderHour(null);
    return;
  }
  try {
    const subscription = await currentSubscription(await registration());
    await savePushSubscription(subscription.endpoint, hour);
  } catch {
    // 다음에 앱을 열 때 다시 맞춘다.
  }
}

/** 서버에서 지우고 구독을 끊는다. 서버에 닿지 못해도 이 기기에서는 끈다(끊긴 구독은 서버가 보낼 때 410을 받아 지운다). */
export async function disableReminder(): Promise<void> {
  try {
    const subscription = await (await registration()).pushManager.getSubscription();
    if (subscription) {
      await removePushSubscription(subscription.endpoint).catch(() => undefined);
      await subscription.unsubscribe().catch(() => false);
    }
  } finally {
    useSkinPassStore.getState().setReminderHour(null);
  }
}
