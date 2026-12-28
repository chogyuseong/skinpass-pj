// @vitest-environment jsdom
// 피부 로그의 유제품 쉬기 8주(2026-12-28): 지난 날의 유제품 답, 주별 요약, 끝난 뒤의 비교, 그만두기.
// 함께 볼 코드: src/client/components/break/BreakReport.tsx, src/client/components/log/SkinLogView.tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/client/App.tsx';
import { dayLabel } from '../src/client/lib/format.ts';
import { weekText } from '../src/client/components/break/BreakCard.tsx';
import { useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';
import { addDays, type DairyAnswer } from '../src/shared/engine/dairyBreak.ts';
import { DEFAULT_PROFILE, type SkinCheckin, type SkinStatus } from '../src/shared/types/domain.ts';

const store = () => useSkinPassStore.getState();
const START = '2026-12-28';
const dayAt = (n: number, hour = 8) => { const [y, m, d] = addDays(START, n - 1).split('-').map(Number); return new Date(y!, m! - 1, d!, hour); };
const nth = (n: number) => addDays(START, n - 1);
const onDay = (n: number) => vi.setSystemTime(dayAt(n));
const checkin = (n: number, status: SkinStatus): SkinCheckin => ({ id: `c${n}`, checkedAt: dayAt(n, 9).toISOString(), status });
const answer = (n: number, a: DairyAnswer) => ({ day: nth(n), answer: a });
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
  vi.useFakeTimers({ toFake: ['Date'] });
  onDay(1);
  localStorage.clear();
  store().resetAll();
  useSkinPassStore.setState({ onboarded: true, onboardedOn: '2026-12-01', tab: 'log' });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

const mount = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } })}><App /></QueryClientProvider>);
const pickDay = (n: number) => fireEvent.click(within(screen.getByRole('group', { name: '체크인할 날' })).getByRole('button', { name: new RegExp(`^${dayLabel(nth(n), dayAt(today))}`) }));
let today = 1;
const setToday = (n: number) => { today = n; onDay(n); };
const started = (patch = {}) => useSkinPassStore.setState({ dairyBreak: { startedOn: START }, ...patch });
const question = (n: number) => screen.queryByRole('group', { name: `${dayLabel(nth(n), dayAt(today))} 유제품을 먹었나요?` });

describe('지난 날의 유제품 답', () => {
  it('지난 날을 고르면 체크인 아래에 그날의 질문이 보이고, 답은 고른 날에 저장된다', () => {
    started();
    setToday(10);
    mount();
    pickDay(7);
    const q = question(7)!;
    expect(q).toBeTruthy();
    // 체크인 버튼 뒤에 온다.
    const checkinGroup = screen.getByRole('group', { name: /아침 피부는 어땠나요/ });
    expect(checkinGroup.compareDocumentPosition(q) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(within(q).getByRole('button', { name: '조금' }));
    expect(store().dairyDays).toEqual([answer(7, 'little')]);
    expect(within(question(7)!).getByRole('button', { name: '조금' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('오늘을 고른 때, 시작 전날, 쉬기 전에는 보이지 않는다', () => {
    started();
    setToday(3);
    mount();
    expect(screen.queryAllByRole('group', { name: /유제품을 먹었나요/ })).toEqual([]);
    pickDay(0);
    expect(screen.queryAllByRole('group', { name: /유제품을 먹었나요/ })).toEqual([]);
    pickDay(2);
    expect(question(2)).toBeTruthy();
    cleanup();
    useSkinPassStore.setState({ dairyBreak: null });
    mount();
    pickDay(2);
    expect(screen.queryAllByRole('group', { name: /유제품을 먹었나요/ })).toEqual([]);
  });
});

describe('주별 요약', () => {
  it('1주부터 이번 주까지 한 줄씩, 모르는 것은 0이 아니라 "없음"으로 적는다', () => {
    started({
      dairyDays: [answer(2, 'ate'), answer(3, 'little'), answer(4, 'none'), ...range(15, 19).map((n) => answer(n, 'none')), answer(20, 'ate')],
      checkins: [checkin(2, 'INFLAMED_ACNE'), checkin(16, 'INFLAMED_ACNE'), checkin(17, 'OILY_CONGESTED'), checkin(18, 'REDNESS'), checkin(22, 'INFLAMED_ACNE')],
    });
    setToday(23);
    mount();
    const list = screen.getByRole('list', { name: '주별 기록' });
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      '1주 · 유제품 먹은 날 2일 · 트러블 1일',
      '2주 · 기록 없음',
      '3주 · 쉰 날 5일 · 트러블 2일',
      '4주 · 유제품 답 없음 · 트러블 1일',
    ]);
  });

  // 홈(WeekLine)과 피부 로그(Weeks)가 같이 쓰는 문구(검토 2026-12-28).
  it('weekText: 답이 없으면 유제품 답 없음, 체크인이 없으면 피부 체크인 없음, 둘 다 없으면 기록 없음', () => {
    const w = (week: number, answered: number, ate: number, rested: number, checkins: number, flares: number) => ({ week, answered, ate, rested, checkins, flares });
    expect(weekText(w(1, 3, 2, 1, 1, 1))).toBe('유제품 먹은 날 2일 · 트러블 1일');
    expect(weekText(w(2, 0, 0, 0, 7, 0))).toBe('유제품 답 없음 · 트러블 0일');
    expect(weekText(w(3, 5, 0, 5, 3, 2))).toBe('쉰 날 5일 · 트러블 2일');
    expect(weekText(w(4, 2, 1, 1, 0, 0))).toBe('쉰 날 1일 · 피부 체크인 없음');
    expect(weekText(w(1, 2, 0, 2, 0, 0))).toBe('유제품 먹은 날 0일 · 피부 체크인 없음');
    expect(weekText(w(5, 0, 0, 0, 0, 0))).toBe('기록 없음');
  });
});

describe('피부 로그 배치', () => {
  // 체크인할 날 줄(overflow-x-auto)에 position이 없으면 안의 sr-only(absolute) 글자가 줄 밖으로 새어 main이 가로로 넓어진다(375 → 630).
  it('체크인할 날 줄은 relative다', () => {
    mount();
    expect(screen.getByRole('group', { name: '체크인할 날' }).className.split(' ')).toContain('relative');
  });
});

describe('끝난 뒤', () => {
  const finished = (patch = {}) => started({
    dairyDays: [...range(2, 14).map((n) => answer(n, 'ate')), ...range(15, 56).map((n) => answer(n, 'none'))],
    checkins: [...range(1, 14).map((n) => checkin(n, n <= 7 ? 'INFLAMED_ACNE' : 'CLEAR')), ...range(29, 56).map((n) => checkin(n, n < 35 ? 'INFLAMED_ACNE' : 'CLEAR'))],
    ...patch,
  });

  it('홈과 같은 비교 문장과 새로 시작하기(안내 창을 연다)가 보인다', () => {
    finished();
    setToday(58);
    mount();
    const report = screen.getByRole('region', { name: '유제품 쉬기 8주' });
    expect(within(report).getByText('쉬는 동안 트러블이 적었습니다')).toBeTruthy();
    expect(within(report).getByText('평소 14번 중 7번, 쉬는 동안 28번 중 6번')).toBeTruthy();
    expect(within(report).getByText(/다른 이유이거나 우연일 수 있습니다/).closest('details')).toBeNull();
    expect(within(report).getAllByRole('listitem')).toHaveLength(8);
    fireEvent.click(within(report).getByRole('button', { name: '새로 시작하기' }));
    expect(screen.getByRole('dialog', { name: '유제품 쉬기 8주 시작하기' })).toBeTruthy();
  });

  it('차단 모드가 켜져 있으면 새로 시작하기를 보이지 않는다', () => {
    finished({ profile: { ...DEFAULT_PROFILE, strictDairyFree: true } });
    setToday(58);
    mount();
    expect(screen.queryByRole('button', { name: '새로 시작하기' })).toBeNull();
  });
});

describe('마친 기록 치우기', () => {
  it('8주를 마친 뒤에는 그만두기가 아니라 마친 기록 치우기이고, 빨강을 쓰지 않는다', () => {
    started({ dairyDays: [answer(2, 'ate')] });
    setToday(58);
    mount();
    expect(screen.queryByRole('button', { name: '그만두기' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '마친 기록 치우기' }));
    const sheet = screen.getByRole('dialog', { name: '마친 유제품 쉬기를 치울까요' });
    expect(within(sheet).getByRole('heading', { name: '마친 유제품 쉬기를 치울까요' })).toBeTruthy();
    expect(within(sheet).getByText('홈과 피부 로그에서 이 카드가 사라집니다. 지금까지의 답과 체크인은 지워지지 않습니다.')).toBeTruthy();
    expect(document.activeElement).toBe(within(sheet).getByRole('button', { name: '취소' }));
    const ok = within(sheet).getByRole('button', { name: '치우기' });
    expect(ok.className).not.toContain('text-high');
    fireEvent.click(ok);
    expect(store().dairyBreak).toBeNull();
    expect(store().dairyDays).toEqual([answer(2, 'ate')]);
  });
});

describe('그만두기', () => {
  it('확인 창을 거쳐 그만두면 쉬기만 없어지고 답은 그대로다. 처음 포커스는 취소다', () => {
    started({ dairyDays: [answer(2, 'ate')] });
    setToday(5);
    mount();
    fireEvent.click(screen.getByRole('button', { name: '그만두기' }));
    const sheet = screen.getByRole('dialog', { name: '유제품 쉬기 그만두기' });
    expect(within(sheet).getByText(/지금까지의 답과 체크인은 지워지지 않습니다/)).toBeTruthy();
    expect(document.activeElement).toBe(within(sheet).getByRole('button', { name: '취소' }));
    fireEvent.click(within(sheet).getByRole('button', { name: '취소' }));
    expect(store().dairyBreak).toEqual({ startedOn: START });
    fireEvent.click(screen.getByRole('button', { name: '그만두기' }));
    const ok = within(screen.getByRole('dialog', { name: '유제품 쉬기 그만두기' })).getByRole('button', { name: '그만두기' });
    // 지워지는 것이 없는 동작이라 빨강을 쓰지 않는다.
    expect(ok.className).not.toContain('text-high');
    fireEvent.click(ok);
    expect(store().dairyBreak).toBeNull();
    expect(store().dairyDays).toEqual([answer(2, 'ate')]);
    expect(screen.queryByRole('region', { name: '유제품 쉬기 8주' })).toBeNull();
  });
});
