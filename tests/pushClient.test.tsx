// @vitest-environment jsdom
// 아침 체크인 푸시 알림(앱 쪽): 지원 여부, 켜기·끄기, 프로필의 설정, 알림을 눌러 연 주소.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/client/App.tsx';
import { ProfileView } from '../src/client/components/profile/ProfileView.tsx';
import { disableReminder, enableReminder, pushSupport, syncReminder } from '../src/client/lib/push.ts';
import { readReminderHour, useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';

const store = () => useSkinPassStore.getState();
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc';
const KEY = 'BNJjBRaF6wpm20_STjkOHx9KCGyR-6NoKdciCtHnOqgtZxT8tzF9wHzLXBcnUOgnhdgKMnhdSAKX84_b-b1WlVA';

type Existing = { endpoint: string; unsubscribe: () => Promise<boolean>; options?: { applicationServerKey: ArrayBuffer | null } };
const keyBuffer = (k: string) => Uint8Array.from(atob(k.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)).buffer;
function installPush({ permission = 'granted' as NotificationPermission, existing = null as Existing | null } = {}) {
  const unsubscribe = vi.fn(async () => true);
  const subscribe = vi.fn(async () => ({ endpoint: ENDPOINT, unsubscribe }));
  const reg = { pushManager: { getSubscription: vi.fn(async () => existing), subscribe } };
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { ready: Promise.resolve(reg) } });
  vi.stubGlobal('PushManager', function PushManager() {});
  vi.stubGlobal('Notification', { permission, requestPermission: vi.fn(async () => permission) });
  const fetchMock = vi.fn(async (url: string) => new Response(JSON.stringify(url.endsWith('/key') ? { publicKey: KEY } : { ok: true }), { status: 200, headers: { 'content-type': 'application/json' } }));
  vi.stubGlobal('fetch', fetchMock);
  return { subscribe, unsubscribe, fetchMock, reg };
}
const posts = (fetchMock: ReturnType<typeof vi.fn>) => fetchMock.mock.calls.filter(([, init]) => (init as RequestInit | undefined)?.method === 'POST').map(([u, init]) => [u, JSON.parse(String((init as RequestInit).body))]);

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  localStorage.clear();
  store().resetAll();
  useSkinPassStore.setState({ onboarded: true });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); Reflect.deleteProperty(navigator, 'serviceWorker'); history.replaceState(null, '', '/'); });

describe('지원 여부', () => {
  it('서비스 워커나 푸시가 없으면 쓸 수 없다', () => expect(pushSupport()).toBe('unsupported'));
  it('iPhone에서 홈 화면 앱이 아니면 먼저 설치하라고 한다', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15');
    expect(pushSupport()).toBe('install-first');
  });
  it('모두 있으면 쓸 수 있다', () => {
    installPush();
    expect(pushSupport()).toBe('ok');
  });
});

describe('켜기와 끄기', () => {
  it('허락을 받아 구독하고, 주소와 시각만 서버에 보낸다', async () => {
    const { subscribe, fetchMock } = installPush();
    await enableReminder(8);
    expect(subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }));
    expect(posts(fetchMock)).toEqual([['/api/push', { endpoint: ENDPOINT, hour: 8 }]]);
    expect(store().reminderHour).toBe(8);
  });
  it('이미 구독이 있으면 그것을 쓴다', async () => {
    const { subscribe } = installPush({ existing: { endpoint: ENDPOINT, unsubscribe: async () => true } });
    await enableReminder(9);
    expect(subscribe).not.toHaveBeenCalled();
    expect(store().reminderHour).toBe(9);
  });
  it('알림을 허락하지 않으면 켜지 않고 이유를 알린다', async () => {
    installPush({ permission: 'denied' });
    await expect(enableReminder(8)).rejects.toThrow(/알림을 허용/);
    expect(store().reminderHour).toBeNull();
  });
  it('끄면 서버에서 지우고 구독도 끊는다', async () => {
    const unsubscribe = vi.fn(async () => true);
    const { fetchMock } = installPush({ existing: { endpoint: ENDPOINT, unsubscribe } });
    useSkinPassStore.setState({ reminderHour: 8 });
    await disableReminder();
    expect(posts(fetchMock)).toEqual([['/api/push/unsubscribe', { endpoint: ENDPOINT }]]);
    expect(unsubscribe).toHaveBeenCalled();
    expect(store().reminderHour).toBeNull();
  });
  it('서버에서 지우지 못해도 이 기기에서는 끈다(받는 서비스가 없어진 구독은 서버가 나중에 지운다)', async () => {
    const unsubscribe = vi.fn(async () => true);
    const { fetchMock } = installPush({ existing: { endpoint: ENDPOINT, unsubscribe } });
    fetchMock.mockImplementation(async () => { throw new TypeError('offline'); });
    useSkinPassStore.setState({ reminderHour: 8 });
    await disableReminder();
    expect(unsubscribe).toHaveBeenCalled();
    expect(store().reminderHour).toBeNull();
  });
});

describe('스물한 번째 리뷰', () => {
  it('21-3 키가 바뀐 옛 구독은 끊고 새 키로 다시 만든다', async () => {
    const unsubscribe = vi.fn(async () => true);
    const old = new Uint8Array(65).fill(4).buffer;
    const { subscribe } = installPush({ existing: { endpoint: 'https://fcm.googleapis.com/fcm/send/old', unsubscribe, options: { applicationServerKey: old } } });
    await enableReminder(8);
    expect(unsubscribe).toHaveBeenCalled();
    expect(subscribe).toHaveBeenCalled();
  });
  it('21-3 키가 같은 구독은 그대로 쓴다', async () => {
    const unsubscribe = vi.fn(async () => true);
    const { subscribe } = installPush({ existing: { endpoint: ENDPOINT, unsubscribe, options: { applicationServerKey: keyBuffer(KEY) } } });
    await enableReminder(8);
    expect(unsubscribe).not.toHaveBeenCalled();
    expect(subscribe).not.toHaveBeenCalled();
  });
  it('21-4 앱을 열면 구독을 다시 서버에 맞춘다(서버가 지운 구독을 되살림)', async () => {
    const { fetchMock } = installPush({ existing: { endpoint: ENDPOINT, unsubscribe: async () => true, options: { applicationServerKey: keyBuffer(KEY) } } });
    useSkinPassStore.setState({ reminderHour: 8 });
    await syncReminder();
    expect(posts(fetchMock)).toEqual([['/api/push', { endpoint: ENDPOINT, hour: 8 }]]);
  });
  it('21-4 브라우저의 구독이 없어졌으면 새로 만들어 맞춘다', async () => {
    const { subscribe, fetchMock } = installPush();
    useSkinPassStore.setState({ reminderHour: 9 });
    await syncReminder();
    expect(subscribe).toHaveBeenCalled();
    expect(posts(fetchMock)).toEqual([['/api/push', { endpoint: ENDPOINT, hour: 9 }]]);
  });
  it('21-4 알림 허락을 거둬들였으면 꺼진 것으로 보여 준다', async () => {
    const { fetchMock } = installPush({ permission: 'denied' });
    useSkinPassStore.setState({ reminderHour: 8 });
    await syncReminder();
    expect(store().reminderHour).toBeNull();
    expect(posts(fetchMock)).toEqual([]);
  });
  it('알림이 꺼져 있으면 아무것도 하지 않는다', async () => {
    const { fetchMock } = installPush();
    await syncReminder();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('저장', () => {
  it('정해진 시각만 읽는다', () => {
    expect(readReminderHour({ reminderHour: 8 })).toBe(8);
    expect(readReminderHour({ reminderHour: 3 })).toBeNull();
    expect(readReminderHour({})).toBeNull();
  });
});

describe('프로필의 알림 설정', () => {
  it('쓸 수 없는 브라우저면 그렇게 알린다', () => {
    render(<ProfileView />);
    expect(within(screen.getByRole('region', { name: '아침 체크인 알림' })).getByText(/이 브라우저에서는/)).toBeTruthy();
  });
  it('시각을 골라 켜고, 무엇을 서버에 남기는지 알린다', async () => {
    installPush();
    render(<ProfileView />);
    const section = screen.getByRole('region', { name: '아침 체크인 알림' });
    expect(within(section).getByText(/알림 주소와 받을 시각만/)).toBeTruthy();
    fireEvent.click(within(section).getByRole('button', { name: '8시' }));
    fireEvent.click(within(section).getByRole('switch', { name: /아침 체크인 알림 받기/ }));
    await waitFor(() => expect(store().reminderHour).toBe(8));
    expect(within(section).getByRole('switch', { name: /아침 체크인 알림 받기/ }).getAttribute('aria-checked')).toBe('true');
  });
  it('켜지 못하면 이유를 보여 준다', async () => {
    installPush({ permission: 'denied' });
    render(<ProfileView />);
    const section = screen.getByRole('region', { name: '아침 체크인 알림' });
    fireEvent.click(within(section).getByRole('switch', { name: /아침 체크인 알림 받기/ }));
    expect(await within(section).findByRole('alert')).toBeTruthy();
  });
});

describe('모든 기록 지우기', () => {
  it('알림도 끈다(서버의 구독까지 지운다)', async () => {
    const unsubscribe = vi.fn(async () => true);
    const { fetchMock } = installPush({ existing: { endpoint: ENDPOINT, unsubscribe } });
    useSkinPassStore.setState({ reminderHour: 8 });
    render(<ProfileView />);
    fireEvent.click(screen.getByRole('button', { name: '모든 기록 지우기' }));
    fireEvent.click(screen.getByRole('button', { name: '모두 지우기' }));
    await waitFor(() => expect(unsubscribe).toHaveBeenCalled());
    expect(posts(fetchMock)).toEqual([['/api/push/unsubscribe', { endpoint: ENDPOINT }]]);
  });
});

describe('알림을 눌러 열었을 때', () => {
  // 2026-12-28부터 아침 체크인과 유제품 질문이 홈에 있어 홈을 연다(전에는 피부 로그).
  it('홈을 연다', () => {
    useSkinPassStore.setState({ tab: 'dining' });
    history.replaceState(null, '', '/#checkin');
    render(<QueryClientProvider client={new QueryClient()}><App /></QueryClientProvider>);
    expect(store().tab).toBe('home');
    expect(location.hash).toBe('');
  });
});
