// @vitest-environment jsdom
// 홈의 "먹기 전에 확인"과 홈의 순서, 시작 안내(2026-12-28 음식 사진, 계획 Task 5).
// 함께 볼 코드: src/client/components/home/EatCard.tsx, src/client/components/home/HomeView.tsx, src/client/components/onboarding/WelcomeSheet.tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/client/App.tsx';
import { useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';
import { DEFAULT_PROFILE } from '../src/shared/types/domain.ts';

const store = () => useSkinPassStore.getState();
let ready = false;
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  ready = false;
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url === '/api/photo/status') return Response.json(ready ? { ready: true, vendor: '테스트 업체', minAge: null } : { ready: false });
    throw new TypeError('offline');
  }));
  localStorage.clear();
  store().resetAll();
  useSkinPassStore.setState({ onboarded: true, onboardedOn: '2026-12-01', tab: 'home' });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const mount = async () => {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } })}><App /></QueryClientProvider>);
  await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
};
const card = () => screen.getByRole('region', { name: '먹기 전에 확인' });
const pressed = (name: string) => within(screen.getByRole('group', { name: '찾는 방법' })).getByRole('button', { name }).getAttribute('aria-pressed');
/** a가 문서에서 b보다 앞에 있는지 */
const before = (a: Element, b: Element) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

describe('먹기 전에 확인', () => {
  it('준비 전: 첫 버튼은 바코드로 확인이고, 준비 중 줄의 예시 보기는 사진 갈래를 연다', async () => {
    await mount();
    const buttons = within(card()).getAllByRole('button');
    expect(buttons[0]!.textContent).toBe('바코드로 확인');
    expect(buttons[0]!.className).toContain('btn-primary');
    expect(within(card()).getByRole('button', { name: '카페·외식 메뉴' })).toBeTruthy();
    expect(within(card()).getByText('음식 사진으로 알아보기 · 준비 중')).toBeTruthy();
    expect(within(card()).getByText('베타라 등록된 상품이 아직 적습니다')).toBeTruthy();
    expect(within(card()).queryByRole('button', { name: '음식 사진 찍기' })).toBeNull();
    fireEvent.click(within(card()).getByRole('button', { name: '예시 보기' }));
    expect(store().tab).toBe('scan');
    expect(pressed('음식 사진')).toBe('true');
    expect(screen.getByText('음식 사진 읽기는 준비 중입니다')).toBeTruthy();
  });

  it('준비 전: 바코드로 확인은 바코드 갈래를, 카페·외식 메뉴는 카페·외식 탭을 연다', async () => {
    await mount();
    fireEvent.click(within(card()).getByRole('button', { name: '바코드로 확인' }));
    expect(store().tab).toBe('scan');
    expect(pressed('바코드')).toBe('true');
    act(() => store().setTab('home'));
    fireEvent.click(within(card()).getByRole('button', { name: '카페·외식 메뉴' }));
    expect(store().tab).toBe('dining');
  });

  it('준비됨: 첫 버튼은 음식 사진 찍기이고 사진 갈래를 연다. 바코드는 바코드 갈래를 연다', async () => {
    ready = true;
    await mount();
    const first = within(card()).getAllByRole('button')[0]!;
    expect(first.textContent).toBe('음식 사진 찍기');
    expect(first.className).toContain('btn-primary');
    expect(within(card()).queryByText(/준비 중/)).toBeNull();
    fireEvent.click(first);
    expect(store().tab).toBe('scan');
    expect(pressed('음식 사진')).toBe('true');
    act(() => store().setTab('home'));
    fireEvent.click(within(card()).getByRole('button', { name: '바코드' }));
    expect(pressed('바코드')).toBe('true');
    act(() => store().setTab('home'));
    fireEvent.click(within(card()).getByRole('button', { name: '카페·외식' }));
    expect(store().tab).toBe('dining');
  });

  it('검색 줄은 검색 창을 연다', async () => {
    await mount();
    fireEvent.click(within(card()).getByRole('button', { name: /이름 또는 바코드 숫자로 찾기/ }));
    expect(screen.getByRole('searchbox')).toBeTruthy();
  });

  it('누르는 곳 사이에 틈이 있다', async () => {
    ready = true;
    await mount();
    const row = within(card()).getByRole('button', { name: '바코드' }).parentElement!;
    expect(row.className).toMatch(/gap-/);
  });
});

describe('홈의 순서', () => {
  it('쉬기 전: 먹기 전에 확인 → 아침 체크인 → 쉬기 한 줄', async () => {
    await mount();
    const checkin = screen.getByRole('region', { name: '오늘 아침 피부는 어떤가요' });
    const intro = screen.getByRole('region', { name: '유제품 쉬기 8주' });
    expect(before(card(), checkin)).toBe(true);
    expect(before(checkin, intro)).toBe(true);
    expect(within(intro).getByText('원하면 유제품을 쉬며 내 피부 기록을 비교해 볼 수 있습니다')).toBeTruthy();
    fireEvent.click(within(intro).getByRole('button', { name: '알아보기' }));
    const sheet = screen.getByRole('dialog', { name: '유제품 쉬기 8주 시작하기' });
    // 쉬기 카드에서 뺀 설명은 시작 창에 있다. 유제품 때문인지 알려 주지 않는다는 말은 시작 버튼 바로 위에 둔다.
    expect(within(sheet).getByText(/처음 2주는 평소대로/)).toBeTruthy();
    expect(within(sheet).getByText(/매일 두 번 누르면 됩니다/)).toBeTruthy();
    expect(within(sheet).getByText(/8주 뒤에는 쉬기 전과 쉬는 동안의 내 기록을 나란히/)).toBeTruthy();
    const caveat = within(sheet).getByText(/유제품 때문인지는 이 기록만으로 알 수 없습니다/);
    expect(caveat.nextElementSibling?.textContent).toBe('오늘부터 시작하기');
  });

  it('차단 모드에는 쉬기 줄이 없다', async () => {
    useSkinPassStore.setState({ profile: { ...DEFAULT_PROFILE, strictDairyFree: true } });
    await mount();
    expect(card()).toBeTruthy();
    expect(screen.queryByRole('region', { name: '유제품 쉬기 8주' })).toBeNull();
  });

  it('쉬는 중: 어제 유제품과 아침 체크인이 먹기 전에 확인보다 앞이다', async () => {
    useSkinPassStore.setState({ dairyBreak: { startedOn: '2026-12-01' } });
    await mount();
    const dairy = screen.getByRole('group', { name: '어제 유제품을 먹었나요?' });
    const checkin = screen.getByRole('region', { name: '오늘 아침 피부는 어떤가요' });
    expect(before(dairy, checkin)).toBe(true);
    expect(before(checkin, card())).toBe(true);
  });
});

describe('시작 안내', () => {
  it('먹는 것과 피부를 함께 본다고 말하고, 사진이라는 말이 없다', async () => {
    useSkinPassStore.setState({ onboarded: false });
    await mount();
    const welcome = () => screen.getByRole('dialog', { name: '스킨패스 시작하기' });
    expect(within(welcome()).getByText('먹는 것과 내 피부를 함께 봅니다')).toBeTruthy();
    for (const line of ['상품과 카페 메뉴에 유제품, 당류, 기름이 많은지 찾아봅니다', '원하면 유제품을 8주 쉬며 피부 기록을 비교해 볼 수 있습니다', '기록은 이 기기에만 저장됩니다']) {
      expect(within(welcome()).getByText(line)).toBeTruthy();
    }
    expect(within(welcome()).getByText('먹기 전에 무엇이 들었는지 찾아보고, 아침 피부를 기록합니다. 피부 문제의 이유를 진단하는 앱이 아닙니다.')).toBeTruthy();
    expect(welcome().textContent).not.toContain('사진');
    fireEvent.click(within(welcome()).getByRole('button', { name: '시작하기' }));
    expect(welcome().textContent).not.toContain('사진');
  });
});
