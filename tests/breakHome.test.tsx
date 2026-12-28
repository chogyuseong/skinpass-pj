// @vitest-environment jsdom
// 홈의 유제품 쉬기 8주(2026-12-28): 물방울과 며칠째, 어제 유제품을 먹었는지, 아침 피부 체크인, 이번 주 요약, 8주 뒤 비교.
// 함께 볼 코드: src/client/components/break/*.tsx, src/client/components/home/HomeView.tsx, src/shared/engine/dairyBreak.ts
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/client/App.tsx';
import { dayKey } from '../src/client/lib/format.ts';
import { useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';
import { addDays, type DairyAnswer } from '../src/shared/engine/dairyBreak.ts';
import { DEFAULT_PROFILE, type SkinCheckin, type SkinStatus } from '../src/shared/types/domain.ts';

const store = () => useSkinPassStore.getState();
const START = '2026-12-28';
/** n일째(시작일이 1) 아침 8시 */
const dayAt = (n: number, hour = 8) => { const [y, m, d] = addDays(START, n - 1).split('-').map(Number); return new Date(y!, m! - 1, d!, hour); };
const nth = (n: number) => addDays(START, n - 1);
const onDay = (n: number, hour = 8) => vi.setSystemTime(dayAt(n, hour));
const strict = { ...DEFAULT_PROFILE, strictDairyFree: true };
const checkin = (n: number, status: SkinStatus): SkinCheckin => ({ id: `c${n}`, checkedAt: dayAt(n, 9).toISOString(), status });
const answer = (n: number, a: DairyAnswer) => ({ day: nth(n), answer: a });
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const comeBack = () => act(() => { window.dispatchEvent(new Event('pageshow')); });

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
  vi.useFakeTimers({ toFake: ['Date'] });
  onDay(1);
  localStorage.clear();
  store().resetAll();
  useSkinPassStore.setState({ onboarded: true, onboardedOn: '2026-12-01', tab: 'home' });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); history.replaceState(null, '', '/'); });

const mount = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } })}><App /></QueryClientProvider>);
const dairyGroup = () => screen.getByRole('group', { name: '어제 유제품을 먹었나요?' });
const drop = () => screen.getByRole('img', { name: /^유제품 쉬기 56일 중/ });
const started = (patch = {}) => useSkinPassStore.setState({ dairyBreak: { startedOn: START }, ...patch });

describe('쉬기 전', () => {
  it('일반 모드에는 쉬기 카드가 있고, 안내 창에서 "오늘부터 시작하기"를 눌러야 시작된다', () => {
    onDay(5);
    mount();
    // 2026-12-28 음식 사진: 쉬기 카드는 한 줄이 되었고, "알아보기"가 시작 창을 연다.
    const card = screen.getByRole('region', { name: '유제품 쉬기 8주' });
    fireEvent.click(within(card).getByRole('button', { name: '알아보기' }));
    expect(store().dairyBreak).toBeNull();
    const sheet = screen.getByRole('dialog', { name: '유제품 쉬기 8주 시작하기' });
    expect(within(sheet).getByText(/하루 먹었어도 그대로 이어 가면 됩니다/)).toBeTruthy();
    expect(within(sheet).getByText(/칼슘/)).toBeTruthy();
    expect(within(sheet).getByText(/성장기이거나 임신·수유 중이거나 치료 중이라면 시작하기 전에 의사와 상의하세요/)).toBeTruthy();
    // 우유 알레르기가 있는 사람에게 처음 2주에 평소대로 먹으라고 하지 않는다.
    expect(within(sheet).getByText(/우유 알레르기가 있다면/)).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: '오늘부터 시작하기' }));
    expect(store().dairyBreak).toEqual({ startedOn: nth(5) });
    expect(screen.queryByRole('dialog', { name: '유제품 쉬기 8주 시작하기' })).toBeNull();
    expect(screen.getByText('1일째')).toBeTruthy();
  });

  it('안내 창을 닫으면 시작하지 않는다', () => {
    mount();
    fireEvent.click(within(screen.getByRole('region', { name: '유제품 쉬기 8주' })).getByRole('button', { name: '알아보기' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '닫기' }));
    expect(store().dairyBreak).toBeNull();
  });

  // 2026-12-28 음식 사진: 두 버튼은 "먹기 전에 확인"(home/EatCard.tsx)으로 옮겨 이름이 바뀌었다(사진 모델이 없을 때).
  it('차단 모드에는 쉬기 카드가 없고, 체크인과 두 버튼은 있다', () => {
    useSkinPassStore.setState({ profile: strict });
    mount();
    expect(screen.queryByRole('region', { name: '유제품 쉬기 8주' })).toBeNull();
    expect(screen.getByRole('group', { name: '오늘 아침 피부는 어떤가요' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '카페·외식 메뉴' }));
    expect(store().tab).toBe('dining');
    act(() => store().setTab('home'));
    fireEvent.click(screen.getByRole('button', { name: '바코드로 확인' }));
    expect(store().tab).toBe('scan');
  });
});

describe('쉬는 중', () => {
  it('1일째에는 유제품 버튼 대신 내일부터 묻는다고 알린다', () => {
    started();
    mount();
    expect(screen.getByText('유제품 쉬기 · 1주차')).toBeTruthy();
    expect(screen.getByText('1일째')).toBeTruthy();
    expect(screen.getByText('평소대로 먹는 기간')).toBeTruthy();
    expect(screen.getByText('유제품 질문은 내일 아침부터 시작합니다')).toBeTruthy();
    expect(screen.queryByRole('group', { name: '어제 유제품을 먹었나요?' })).toBeNull();
  });

  it('2일째: 답하면 어제 날짜로 저장되고 눌린 상태가 되며, 물방울이 한 방울 받는다', () => {
    started();
    onDay(2);
    mount();
    expect(drop().getAttribute('aria-label')).toBe('유제품 쉬기 56일 중 0일 기록');
    fireEvent.click(within(dairyGroup()).getByRole('button', { name: '안 먹음' }));
    expect(store().dairyDays).toEqual([answer(1, 'none')]);
    expect(within(dairyGroup()).getByRole('button', { name: '안 먹음' }).getAttribute('aria-pressed')).toBe('true');
    expect(drop().getAttribute('aria-label')).toBe('유제품 쉬기 56일 중 1일 기록');
    expect(drop().getAttribute('data-drip')).toBe('true');
    // 같은 날의 답을 바꾸기만 하면 방울이 새로 떨어지지 않는다(떨어지는 방울이 그대로다).
    const falling = drop().querySelector('.drop-drip');
    fireEvent.click(within(dairyGroup()).getByRole('button', { name: '조금' }));
    expect(store().dairyDays).toEqual([answer(1, 'little')]);
    expect(drop().getAttribute('aria-label')).toBe('유제품 쉬기 56일 중 1일 기록');
    expect(drop().querySelector('.drop-drip')).toBe(falling);
  });

  it('세 답은 같은 모양이고, "먹음"을 경고 색으로 보이지 않는다', () => {
    started();
    onDay(2);
    mount();
    const buttons = within(dairyGroup()).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['안 먹음', '조금', '먹음']);
    fireEvent.click(buttons[2]!);
    const ate = within(dairyGroup()).getByRole('button', { name: '먹음' }).className;
    expect(ate).not.toMatch(/high|caution/);
    fireEvent.click(within(dairyGroup()).getByRole('button', { name: '안 먹음' }));
    expect(within(dairyGroup()).getByRole('button', { name: '안 먹음' }).className).toBe(ate);
  });

  it('18일째: 쉬는 기간과 몇 주차, 이번 주 요약이 보인다', () => {
    started({ dairyDays: [answer(15, 'none'), answer(16, 'none'), answer(17, 'ate')], checkins: [checkin(15, 'INFLAMED_ACNE'), checkin(16, 'CLEAR'), checkin(17, 'REDNESS')] });
    onDay(18);
    mount();
    expect(screen.getByText('유제품 쉬기 · 3주차')).toBeTruthy();
    expect(screen.getByText('18일째')).toBeTruthy();
    expect(screen.getByText('쉬는 기간')).toBeTruthy();
    expect(screen.getByText('이번 주: 쉰 날 2일 · 트러블 1일')).toBeTruthy();
  });

  it('평소 기간의 요약은 먹은 날을 센다', () => {
    started({ dairyDays: [answer(1, 'ate'), answer(2, 'little'), answer(3, 'none')], checkins: [checkin(2, 'OILY_CONGESTED')] });
    onDay(4);
    mount();
    expect(screen.getByText('이번 주: 유제품 먹은 날 2일 · 트러블 1일')).toBeTruthy();
  });

  // 모르는 것을 0이나 "없음"으로 말하지 않는다(검토 2026-12-28).
  it('첫날 아침은 "이번 주: 기록 없음"이고, 체크인이 없으면 트러블 0일 대신 피부 체크인 없음이다', () => {
    started();
    onDay(1);
    mount();
    expect(screen.getByText('이번 주: 기록 없음')).toBeTruthy();
    cleanup();
    started({ dairyDays: [answer(15, 'none'), answer(16, 'none')] });
    onDay(18);
    mount();
    expect(screen.getByText('이번 주: 쉰 날 2일 · 피부 체크인 없음')).toBeTruthy();
    expect(screen.queryByText(/트러블 0일/)).toBeNull();
  });

  it('쉬는 중 홈의 체크인 저장 안내에는 분석까지 남은 횟수를 붙이지 않는다', () => {
    started();
    onDay(3);
    mount();
    fireEvent.click(within(screen.getByRole('group', { name: '오늘 아침 피부는 어떤가요' })).getByRole('button', { name: '맑음' }));
    const card = screen.getByRole('region', { name: '오늘 아침 피부는 어떤가요' });
    expect(within(card).getByRole('status').textContent).toBe('체크인을 저장했습니다.');
  });

  // 글자 200%, 360px에서 물방울이 눌리고 "18일째"가 끊기던 것(검토 2026-12-28). jsdom은 배치를 재지 못해 class로 확인한다.
  it('머리 칸은 좁으면 아래 줄로 내려가고, 물방울은 줄지 않으며 "N일째"는 끊지 않는다', () => {
    started();
    onDay(18);
    mount();
    const dayText = screen.getByText('18일째');
    expect(dayText.className).toContain('whitespace-nowrap');
    const row = drop().closest('.flex-wrap');
    expect(row).toBeTruthy();
    expect(drop().closest('.shrink-0')).toBeTruthy();
    expect(dayText.closest('.flex-1')?.className).toContain('min-w-[min(100%,7rem)]');
  });

  it('5일 동안 답이 없다가 열어도 실패나 처음부터라는 말이 없고, 며칠째인지 그대로다', () => {
    started({ dairyDays: [answer(1, 'ate'), answer(2, 'ate')] });
    onDay(9);
    mount();
    expect(screen.getByText('9일째')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/실패|처음부터/);
    expect(dairyGroup()).toBeTruthy();
  });

  it('켜 둔 채 자정이 지나면 질문이 새 어제로 비워지고, 전날 답은 그대로다', () => {
    started();
    onDay(2, 23);
    mount();
    fireEvent.click(within(dairyGroup()).getByRole('button', { name: '먹음' }));
    onDay(3, 0);
    comeBack();
    expect(within(dairyGroup()).getAllByRole('button').map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false']);
    fireEvent.click(within(dairyGroup()).getByRole('button', { name: '안 먹음' }));
    expect(store().dairyDays).toEqual([answer(1, 'ate'), answer(2, 'none')]);
  });

  it('그린 뒤 날짜가 크게 바뀌어 저장하지 못하면 알린다', () => {
    started();
    onDay(10);
    mount();
    // 화면이 다시 그려지기 전에 기기 시계가 9일 뒤로 갔다. 그려진 어제(9일째)는 이제 7일보다 앞선 날이다.
    onDay(19);
    fireEvent.click(within(dairyGroup()).getByRole('button', { name: '안 먹음' }));
    expect(store().dairyDays).toEqual([]);
    expect(store().toast?.message).toBe('날짜가 바뀌어 저장하지 못했습니다. 다시 눌러 주세요.');
  });

  it('쉬는 중에 유제품 완전 차단을 켜도 진행 화면이 그대로다', () => {
    started({ dairyDays: [answer(1, 'ate')] });
    onDay(3);
    mount();
    act(() => store().updateProfile({ strictDairyFree: true }));
    expect(screen.getByText('3일째')).toBeTruthy();
    expect(dairyGroup()).toBeTruthy();
    expect(store().dairyDays).toEqual([answer(1, 'ate')]);
    expect(drop().getAttribute('aria-label')).toBe('유제품 쉬기 56일 중 1일 기록');
  });

  it('이번 주 요약에서 피부 로그로 갈 수 있다', () => {
    started();
    onDay(3);
    mount();
    fireEvent.click(screen.getByRole('button', { name: /피부 로그 보기/ }));
    expect(store().tab).toBe('log');
  });
});

describe('끝난 뒤', () => {
  // 평소 2~14일은 먹음, 쉬기 15~56일은 안 먹음. 평소 14일 중 트러블 7, 뒤 4주 28일 중 6.
  const finished = (patch = {}) => started({
    dairyDays: [...range(2, 14).map((n) => answer(n, 'ate')), ...range(15, 55).map((n) => answer(n, 'none'))],
    checkins: [...range(1, 14).map((n) => checkin(n, n <= 7 ? 'INFLAMED_ACNE' : 'CLEAR')), ...range(29, 56).map((n) => checkin(n, n < 35 ? 'INFLAMED_ACNE' : 'CLEAR'))],
    ...patch,
  });

  it('57일째: 비교 문장과 횟수, 접지 않은 안내가 보이고, 56일째를 답하지 않았으면 질문도 보인다', () => {
    finished();
    onDay(57);
    mount();
    expect(screen.getByText('쉬는 동안 트러블이 적었습니다')).toBeTruthy();
    expect(screen.getByText('평소 14번 중 7번, 쉬는 동안 28번 중 6번')).toBeTruthy();
    const caveat = screen.getByText(/다른 이유이거나 우연일 수 있습니다/);
    expect(caveat.textContent).toBe('수면, 스트레스, 생리 주기, 계절, 화장품처럼 다른 이유이거나 우연일 수 있습니다. 유제품 때문인지는 이 기록만으로 알 수 없습니다.');
    expect(caveat.closest('details')).toBeNull();
    expect(dairyGroup()).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/원인으로 밝혀|효과|개선|실패/);
  });

  it('비교하지 않은 경우에는 횟수 줄 없이 이유만 알리고, 8주는 끝난 것으로 보인다', () => {
    finished({ checkins: [] });
    onDay(60);
    mount();
    expect(screen.getByText('피부 체크인이 적어 비교하지 않았습니다')).toBeTruthy();
    expect(screen.queryByText(/평소 \d+번 중/)).toBeNull();
    expect(screen.getByText('유제품 쉬기 8주를 마쳤습니다')).toBeTruthy();
    expect(screen.queryByRole('group', { name: '어제 유제품을 먹었나요?' })).toBeNull();
  });

  it('새로 시작하기는 안내 창을 열고, 시작하면 물방울이 0부터다', () => {
    finished();
    onDay(60);
    mount();
    fireEvent.click(screen.getByRole('button', { name: '새로 시작하기' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: '유제품 쉬기 8주 시작하기' })).getByRole('button', { name: '오늘부터 시작하기' }));
    expect(store().dairyBreak).toEqual({ startedOn: nth(60) });
    expect(drop().getAttribute('aria-label')).toBe('유제품 쉬기 56일 중 0일 기록');
    expect(drop().getAttribute('data-drip')).toBe('false');
    expect(store().dairyDays.length).toBeGreaterThan(0);
  });

  it('차단 모드가 켜져 있으면 새로 시작하기를 보이지 않는다(처음 2주에 유제품을 먹으라고 권하게 되므로)', () => {
    finished({ profile: strict });
    onDay(60);
    mount();
    expect(screen.getByText('쉬는 동안 트러블이 적었습니다')).toBeTruthy();
    expect(screen.queryByRole('button', { name: '새로 시작하기' })).toBeNull();
  });
});

describe('홈으로 여는 곳과 설치 권유', () => {
  it('#checkin으로 열면 홈이다(두 질문이 홈에 있다)', () => {
    useSkinPassStore.setState({ tab: 'dining' });
    history.replaceState(null, '', '/#checkin');
    mount();
    expect(store().tab).toBe('home');
    expect(location.hash).toBe('');
  });

  it('설치 권유는 식단 기록과 유제품 답을 합쳐 2개부터 보인다', () => {
    started({ dairyDays: [answer(1, 'ate')] });
    onDay(3);
    mount();
    expect(screen.queryByRole('region', { name: '홈 화면 설치 안내' })).toBeNull();
    fireEvent.click(within(dairyGroup()).getByRole('button', { name: '안 먹음' }));
    expect(screen.getByRole('region', { name: '홈 화면 설치 안내' })).toBeTruthy();
  });

  it('스캔 화면의 체크인 안내를 누르면 홈으로 간다', () => {
    useSkinPassStore.setState({ tab: 'scan' });
    mount();
    fireEvent.click(screen.getByRole('button', { name: '체크인하기' }));
    expect(store().tab).toBe('home');
  });
});

it('기기 날짜는 dayKey로 센다', () => expect(dayKey(dayAt(18))).toBe(nth(18)));
