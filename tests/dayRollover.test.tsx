// @vitest-environment jsdom
// 날짜 넘김(QA-01): 앱을 켜 둔 채 자정이 지나도 화면이 어제에 머물러, 어제 체크인을 덮어쓰던 문제.
// 함께 볼 코드: src/client/lib/useToday.ts, src/client/components/log/SkinLogView.tsx, src/client/components/home/HomeView.tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/client/App.tsx';
import { SkinLogView } from '../src/client/components/log/SkinLogView.tsx';
import { dayKey } from '../src/client/lib/format.ts';
import { useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';

const store = () => useSkinPassStore.getState();
// 기기 시간대의 시각. 22일은 화요일이다.
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute);
const statusOn = (day: number) => store().checkins.find((c) => dayKey(c.checkedAt) === dayKey(at(day, 12)))?.status;
// 화면으로 돌아왔다는 신호
const comeBack = () => act(() => { document.dispatchEvent(new Event('visibilitychange')); });

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
  // 시계만 고정한다. 타이머까지 바꾸면 화면 라이브러리의 기다림이 멈춘다(자정 타이머 테스트만 따로 바꾼다).
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(at(22, 8));
  localStorage.clear();
  store().resetAll();
  useSkinPassStore.setState({ onboarded: true, onboardedOn: '2026-12-01' });
  store().setTab('log');
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('피부 로그의 날짜 넘김', () => {
  it('자정 뒤 화면으로 돌아오면 새 오늘로 바뀌고, 두 번 눌러도 어제 체크인은 그대로다', () => {
    store().checkIn('CLEAR');
    render(<SkinLogView />);
    expect(screen.getByRole('status').textContent).toContain('오늘 체크인을 저장했습니다');
    vi.setSystemTime(at(23, 8));
    comeBack();
    expect(screen.getByRole('heading', { name: '오늘 아침 피부는 어떤가요' })).toBeTruthy();
    // 어제의 "맑음"이 오늘 것처럼 눌려 보이지 않는다.
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('button', { name: '맑음' }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: '화농성' }));
    fireEvent.click(screen.getByRole('button', { name: '화농성' }));
    expect(statusOn(22)).toBe('CLEAR');
    expect(statusOn(23)).toBe('INFLAMED_ACNE');
    expect(store().checkins).toHaveLength(2);
  });

  it('돌아온 신호가 오기 전에 누른 첫 탭도 새 오늘에 저장되고, 화면이 어제로 바뀌지 않는다', () => {
    store().checkIn('CLEAR');
    render(<SkinLogView />);
    vi.setSystemTime(at(23, 8));
    fireEvent.click(screen.getByRole('button', { name: '화농성' }));
    expect(statusOn(23)).toBe('INFLAMED_ACNE');
    expect(screen.getByRole('heading', { name: '오늘 아침 피부는 어떤가요' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '화농성' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: '맑음' }).getAttribute('aria-pressed')).toBe('false');
    // 안 눌린 줄 알고 다시 눌러도 어제 기록은 바뀌지 않는다.
    fireEvent.click(screen.getByRole('button', { name: '화농성' }));
    expect(statusOn(22)).toBe('CLEAR');
    expect(store().checkins).toHaveLength(2);
  });

  it('일부러 고른 지난 날은 날짜가 바뀌어도 그대로 남는다', () => {
    render(<SkinLogView />);
    fireEvent.click(screen.getByRole('button', { name: '어제' }));
    vi.setSystemTime(at(23, 8));
    comeBack();
    // 21일은 이제 "어제"가 아니라 날짜로 보인다.
    expect(screen.getByRole('heading', { name: '12월 21일 아침 피부는 어땠나요' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '맑음' }));
    expect(statusOn(21)).toBe('CLEAR');
    expect(statusOn(23)).toBeUndefined();
  });

  it('고른 지난 날이 7일 범위를 벗어나면 오늘로 돌아간다', () => {
    render(<SkinLogView />);
    const days = screen.getByRole('group', { name: '체크인할 날' });
    fireEvent.click(within(days).getByRole('button', { name: '12월 16일' }));
    vi.setSystemTime(at(23, 8));
    comeBack();
    expect(screen.getByRole('heading', { name: '오늘 아침 피부는 어떤가요' })).toBeTruthy();
  });

  it('보고 있는 동안 자정이 지나면 타이머로 바뀌고, 화면을 닫으면 타이머와 이벤트를 걷는다', () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(at(22, 23, 59));
    store().checkIn('CLEAR');
    const removed = vi.spyOn(document, 'removeEventListener');
    const { unmount } = render(<SkinLogView />);
    expect(screen.getByRole('status').textContent).toContain('오늘 체크인을 저장했습니다');
    act(() => { vi.advanceTimersByTime(2 * 60_000); });
    expect(screen.queryByRole('status')).toBeNull();
    expect(within(screen.getByRole('group', { name: '체크인할 날' })).getByText('어제').closest('button')?.textContent).toContain('체크인함');
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(removed).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
  });

  it('열어 둔 창은 날짜가 바뀌어도 닫히지 않는다', () => {
    store().addLog({ name: '과자', axes: { dairy: 10, sugar: 0, carb: 0, fat: 0 }, totalScore: 10 });
    render(<SkinLogView />);
    fireEvent.click(screen.getByRole('button', { name: '과자 먹은 시각 바꾸기' }));
    vi.setSystemTime(at(23, 8));
    comeBack();
    expect(screen.getByRole('dialog', { name: '먹은 시각 바꾸기' })).toBeTruthy();
  });
});

describe('홈과 안내의 날짜 넘김', () => {
  const mount = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } })}><App /></QueryClientProvider>);
  const log = (totalScore: number) => ({ id: String(Math.random()), name: '시험 상품', consumedAt: at(22, 7).toISOString(), totalScore, axes: { dairy: 0, sugar: 0, carb: 0, fat: 0 } });

  // 오늘 부하(날짜와 물방울)는 2026-12-28에 홈에서 피부 로그 맨 위로 옮겼다(log/TodayLoad.tsx).
  it('피부 로그의 날짜와 오늘 부하가 새 오늘로 바뀐다', () => {
    useSkinPassStore.setState({ tab: 'log', logs: [log(80), log(40)] });
    mount();
    expect(screen.getByText('12월 22일 화요일')).toBeTruthy();
    expect(screen.getByRole('img', { name: '오늘 피부 부하 한도를 넘음' })).toBeTruthy();
    vi.setSystemTime(at(23, 8));
    act(() => { window.dispatchEvent(new Event('focus')); });
    expect(screen.getByText('12월 23일 수요일')).toBeTruthy();
    expect(screen.getByRole('img', { name: '오늘 피부 부하 아직 기록 없음' })).toBeTruthy();
  });

  // 체크인 안내("체크인하기")는 스캔 화면에만 있다. 홈은 2026-12-25부터 체크인 버튼을 직접 보인다.
  it('어제 체크인했어도 새 날에는 스캔 화면의 체크인 안내를 다시 보인다', () => {
    store().checkIn('CLEAR');
    useSkinPassStore.setState({ tab: 'scan' });
    mount();
    expect(screen.queryByRole('button', { name: '체크인하기' })).toBeNull();
    vi.setSystemTime(at(23, 8));
    act(() => { window.dispatchEvent(new Event('pageshow')); });
    expect(screen.getByRole('button', { name: '체크인하기' })).toBeTruthy();
  });

  it('홈의 체크인은 새 날에 비워지고, 눌러도 어제 체크인은 그대로다', () => {
    store().checkIn('CLEAR');
    useSkinPassStore.setState({ tab: 'home' });
    mount();
    const pressed = (name: string) => within(screen.getByRole('group', { name: '오늘 아침 피부는 어떤가요' })).getByRole('button', { name }).getAttribute('aria-pressed');
    expect(pressed('맑음')).toBe('true');
    vi.setSystemTime(at(23, 8));
    act(() => { window.dispatchEvent(new Event('pageshow')); });
    expect(pressed('맑음')).toBe('false');
    fireEvent.click(within(screen.getByRole('group', { name: '오늘 아침 피부는 어떤가요' })).getByRole('button', { name: '화농성' }));
    expect(statusOn(22)).toBe('CLEAR');
    expect(statusOn(23)).toBe('INFLAMED_ACNE');
    expect(store().checkins).toHaveLength(2);
    expect(pressed('화농성')).toBe('true');
  });
});
