// @vitest-environment jsdom
// 기록 개선(고객 불편 분석 4번): 먹은 시각 바꾸기, 지난 체크인 넣기, 앱 안의 아침 체크인 안내.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/client/App.tsx';
import { SkinLogView } from '../src/client/components/log/SkinLogView.tsx';
import { dayKey } from '../src/client/lib/format.ts';
import { useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';

const store = () => useSkinPassStore.getState();
const AXES = { dairy: 10, sugar: 0, carb: 0, fat: 0 };
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return d; };
// datetime-local 입력의 값 형식(기기 시간대)
const local = (d: Date) => `${dayKey(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
  localStorage.clear();
  store().resetAll();
  useSkinPassStore.setState({ onboarded: true });
  store().setTab('scan');
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('먹은 시각 바꾸기(저장소)', () => {
  it('지난 시각으로 바꾼다', () => {
    const id = store().addLog({ name: '과자', axes: AXES, totalScore: 10 });
    const at = daysAgo(2);
    expect(store().setLogTime(id, at.toISOString())).toBe(true);
    expect(store().logs[0]!.consumedAt).toBe(at.toISOString());
  });
  it('앞으로의 시각은 받지 않는다', () => {
    const id = store().addLog({ name: '과자', axes: AXES, totalScore: 10 });
    const before = store().logs[0]!.consumedAt;
    expect(store().setLogTime(id, new Date(Date.now() + 3_600_000).toISOString())).toBe(false);
    expect(store().logs[0]!.consumedAt).toBe(before);
  });
  it('7일보다 전은 받지 않는다', () => {
    const id = store().addLog({ name: '과자', axes: AXES, totalScore: 10 });
    expect(store().setLogTime(id, daysAgo(8).toISOString())).toBe(false);
  });
  it('읽을 수 없는 시각은 받지 않는다', () => {
    const id = store().addLog({ name: '과자', axes: AXES, totalScore: 10 });
    expect(store().setLogTime(id, 'not-a-date')).toBe(false);
  });
});

describe('지난 체크인(저장소)', () => {
  it('어제 체크인을 넣으면 어제 아침 9시로 남는다', () => {
    store().checkIn('INFLAMED_ACNE', dayKey(daysAgo(1)));
    const [c] = store().checkins;
    expect(dayKey(c!.checkedAt)).toBe(dayKey(daysAgo(1)));
    expect(new Date(c!.checkedAt).getHours()).toBe(9);
  });
  it('같은 날 다시 넣으면 바뀐다', () => {
    const day = dayKey(daysAgo(2));
    store().checkIn('CLEAR', day);
    store().checkIn('REDNESS', day);
    expect(store().checkins).toHaveLength(1);
    expect(store().checkins[0]!.status).toBe('REDNESS');
  });
  it('7일보다 전이나 앞으로의 날은 받지 않는다', () => {
    store().checkIn('CLEAR', dayKey(daysAgo(7)));
    store().checkIn('CLEAR', dayKey(daysAgo(-1)));
    store().checkIn('CLEAR', '2026-13-40');
    expect(store().checkins).toEqual([]);
  });
  it('오늘은 지금 시각으로 남긴다(전과 같음)', () => {
    const before = Date.now();
    store().checkIn('CLEAR');
    expect(Date.parse(store().checkins[0]!.checkedAt)).toBeGreaterThanOrEqual(before);
  });
});

describe('피부 로그 화면', () => {
  it('기록의 시각을 눌러 바꾼다', () => {
    store().addLog({ name: '과자', axes: AXES, totalScore: 10 });
    render(<SkinLogView />);
    fireEvent.click(screen.getByRole('button', { name: '과자 먹은 시각 바꾸기' }));
    const sheet = screen.getByRole('dialog', { name: '먹은 시각 바꾸기' });
    const at = daysAgo(1);
    at.setHours(12, 30, 0, 0);
    fireEvent.change(within(sheet).getByLabelText('먹은 시각'), { target: { value: local(at) } });
    fireEvent.click(within(sheet).getByRole('button', { name: '저장' }));
    expect(new Date(store().logs[0]!.consumedAt).getTime()).toBe(at.getTime());
    expect(screen.queryByRole('dialog', { name: '먹은 시각 바꾸기' })).toBeNull();
    expect(within(screen.getByRole('region', { name: '식단 기록' })).getByText('어제')).toBeTruthy();
  });
  it('받을 수 없는 시각이면 창에서 알린다', () => {
    store().addLog({ name: '과자', axes: AXES, totalScore: 10 });
    render(<SkinLogView />);
    fireEvent.click(screen.getByRole('button', { name: '과자 먹은 시각 바꾸기' }));
    const sheet = screen.getByRole('dialog', { name: '먹은 시각 바꾸기' });
    fireEvent.change(within(sheet).getByLabelText('먹은 시각'), { target: { value: local(daysAgo(9)) } });
    fireEvent.click(within(sheet).getByRole('button', { name: '저장' }));
    expect(within(sheet).getByRole('alert').textContent).toContain('최근 7일');
  });
  it('시각을 비우고 저장하면 오류 없이 창에서 알린다(QA-03)', () => {
    store().addLog({ name: '과자', axes: AXES, totalScore: 10 });
    const before = store().logs[0]!.consumedAt;
    render(<SkinLogView />);
    fireEvent.click(screen.getByRole('button', { name: '과자 먹은 시각 바꾸기' }));
    const sheet = screen.getByRole('dialog', { name: '먹은 시각 바꾸기' });
    fireEvent.change(within(sheet).getByLabelText('먹은 시각'), { target: { value: '' } });
    fireEvent.click(within(sheet).getByRole('button', { name: '저장' }));
    expect(within(sheet).getByRole('alert').textContent).toContain('최근 7일');
    expect(screen.getByRole('dialog', { name: '먹은 시각 바꾸기' })).toBeTruthy();
    expect(store().logs[0]!.consumedAt).toBe(before);
  });
  it('시각 오류를 입력 칸과 연결하고 입력 칸으로 포커스를 옮긴다(QA-09)', () => {
    store().addLog({ name: '과자', axes: AXES, totalScore: 10 });
    render(<SkinLogView />);
    fireEvent.click(screen.getByRole('button', { name: '과자 먹은 시각 바꾸기' }));
    const sheet = screen.getByRole('dialog', { name: '먹은 시각 바꾸기' });
    const input = within(sheet).getByLabelText('먹은 시각');
    expect(input.getAttribute('aria-invalid')).toBeNull();
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.click(within(sheet).getByRole('button', { name: '저장' }));
    const alert = within(sheet).getByRole('alert');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')?.split(' ')).toContain(alert.id);
    expect(document.activeElement).toBe(input);
  });
  it('식단 기록은 기록 있는 날 14일까지 보이고, 더 보기로 14일씩 더 보인다(QA-07)', () => {
    // 기록 있는 날 30일. 저장소의 setLogTime은 7일까지만 받으므로 직접 넣는다.
    const logs = Array.from({ length: 30 }, (_, i) => {
      const at = daysAgo(i);
      at.setHours(12, 0, 0, 0);
      return { id: `l${i}`, name: `음식${i}`, consumedAt: at.toISOString(), axes: AXES, totalScore: 10 };
    });
    useSkinPassStore.setState({ logs });
    render(<SkinLogView />);
    const region = screen.getByRole('region', { name: '식단 기록' });
    const shown = () => within(region).queryAllByRole('button', { name: /기록 삭제$/ }).length;
    expect(shown()).toBe(14);
    fireEvent.click(within(region).getByRole('button', { name: '이전 기록 더 보기' }));
    expect(shown()).toBe(28);
    fireEvent.click(within(region).getByRole('button', { name: '이전 기록 더 보기' }));
    expect(shown()).toBe(30);
    expect(within(region).queryByRole('button', { name: '이전 기록 더 보기' })).toBeNull();
  });
  it('숨은 날이 없으면 더 보기 버튼이 없다', () => {
    store().addLog({ name: '과자', axes: AXES, totalScore: 10 });
    render(<SkinLogView />);
    expect(screen.queryByRole('button', { name: '이전 기록 더 보기' })).toBeNull();
  });
  it('지난 날을 골라 체크인한다', () => {
    render(<SkinLogView />);
    fireEvent.click(screen.getByRole('button', { name: '어제' }));
    expect(screen.getByRole('heading', { name: '어제 아침 피부는 어땠나요' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '화농성' }));
    expect(dayKey(store().checkins[0]!.checkedAt)).toBe(dayKey(daysAgo(1)));
    expect(screen.getByRole('button', { name: '화농성' }).getAttribute('aria-pressed')).toBe('true');
  });
  it('체크인한 날은 날짜 버튼에 표시한다', () => {
    store().checkIn('CLEAR', dayKey(daysAgo(2)));
    render(<SkinLogView />);
    const days = screen.getByRole('group', { name: '체크인할 날' });
    expect(within(days).getAllByRole('button')).toHaveLength(7);
    expect(within(days).getByText(/체크인함/)).toBeTruthy();
  });
});

describe('아침 체크인 안내', () => {
  const mount = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } })}><App /></QueryClientProvider>);
  // 2026-12-28부터 아침 체크인이 홈에 있어 홈으로 간다(전에는 피부 로그).
  it('오늘 체크인을 하지 않았으면 스캔 화면에서 알리고, 누르면 홈으로 간다', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: '체크인하기' }));
    expect(store().tab).toBe('home');
  });
  it('오늘 체크인을 했으면 알리지 않는다', () => {
    store().checkIn('CLEAR');
    mount();
    expect(screen.queryByRole('button', { name: '체크인하기' })).toBeNull();
  });
  it('닫으면 다시 열 때까지 알리지 않는다', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: '체크인 안내 닫기' }));
    expect(screen.queryByRole('button', { name: '체크인하기' })).toBeNull();
  });
  it('시작 안내를 마친 날에는 알리지 않는다', () => {
    useSkinPassStore.setState({ onboardedOn: dayKey(new Date()) });
    mount();
    expect(screen.queryByRole('button', { name: '체크인하기' })).toBeNull();
  });
  it('시작 안내를 마치기 전에는 알리지 않는다', () => {
    useSkinPassStore.setState({ onboarded: false });
    mount();
    expect(screen.queryByRole('button', { name: '체크인하기' })).toBeNull();
  });
  it('시작한 다음 날부터는 알린다', () => {
    useSkinPassStore.setState({ onboardedOn: dayKey(daysAgo(1)) });
    mount();
    expect(screen.getByRole('button', { name: '체크인하기' })).toBeTruthy();
  });
});
