// @vitest-environment jsdom
// 홈(대시보드, 2026-12-09 시안 반영): 앱을 열면 홈이 먼저 보이고, 스캔으로 가기·체크인·최근 상품을 보여 준다.
// 2026-12-28부터 오늘 부하(물방울과 항목 막대)는 피부 로그 맨 위에 있다(log/TodayLoad.tsx). 그 테스트는 피부 로그 탭에서 그린다.
// 유제품 쉬기 8주는 tests/breakHome.test.tsx가 다룬다.
// 함께 볼 코드: src/client/components/home/HomeView.tsx, src/client/components/log/TodayLoad.tsx, src/client/components/layout/AppShell.tsx(탭과 부하 표시)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/client/App.tsx';
import { loadStatus } from '../src/client/components/home/HomeView.tsx';
import { useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';
import { PRODUCTS } from '../src/shared/data/seedData.ts';
import { DEFAULT_PROFILE, type Product } from '../src/shared/types/domain.ts';

const store = () => useSkinPassStore.getState();
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
  localStorage.clear();
  store().resetAll();
  useSkinPassStore.setState({ onboarded: true, tab: 'home' });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const mount = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } })}><App /></QueryClientProvider>);
const log = (totalScore: number, dairy = 0) => ({ id: String(Math.random()), name: '시험 상품', consumedAt: new Date().toISOString(), totalScore, axes: { dairy, sugar: 0, carb: 0, fat: 0 } });

describe('홈', () => {
  it('처음 상태는 홈 탭이다', () => {
    localStorage.clear();
    store().resetAll();
    expect(useSkinPassStore.getInitialState().tab).toBe('home');
  });

  it('오늘 부하와 하루 한도를 보여 주고, 글로도 상태를 알린다', () => {
    useSkinPassStore.setState({ tab: 'log', logs: [log(30, 20)] });
    mount();
    expect(screen.getByRole('img', { name: '오늘 피부 부하 한도까지 여유' })).toBeTruthy();
    expect(screen.getAllByText('한도까지 여유').length).toBeGreaterThan(0);
    // 배점에 출처가 없어 오늘 부하에는 숫자를 보이지 않는다(lib/loadStatus.ts). 아래 식단 기록 목록의 점수는 피부 로그에 원래 있던 것이다.
    const card = screen.getByRole('region', { name: '오늘의 피부 부하' });
    expect(within(card).queryByText('20pt')).toBeNull();
    expect(within(card).queryByText('30')).toBeNull();
    expect(card.textContent).not.toMatch(/\b30\b/);
  });

  it('한도를 넘으면 한도를 넘었다고 알린다', () => {
    useSkinPassStore.setState({ tab: 'log', logs: [log(80), log(40)] });
    mount();
    expect(screen.getAllByText('한도를 넘음').length).toBeGreaterThan(0);
    expect(screen.getByRole('img', { name: '오늘 피부 부하 한도를 넘음' })).toBeTruthy();
  });

  it('한도를 꼭 채우면 물방울과 제목줄이 같은 말로 "한도를 채움"이라고 알린다(QA-27)', () => {
    useSkinPassStore.setState({ tab: 'log', logs: [log(60), log(40)] });
    mount();
    expect(screen.getByRole('img', { name: '오늘 피부 부하 한도를 채움' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /오늘 피부 부하 한도를 채움/ })).toBeTruthy();
    expect(document.body.textContent).not.toContain('한도에 가까움');
  });

  it('제목줄의 부하 표시는 홈에서는 숨기고 다른 탭에서는 보인다', () => {
    useSkinPassStore.setState({ logs: [log(80), log(40)] });
    mount();
    // 홈은 부하 카드가 같은 상태를 보여 주므로 제목줄에는 없다.
    expect(screen.queryByRole('button', { name: /오늘 피부 부하/ })).toBeNull();
    act(() => store().setTab('dining'));
    fireEvent.click(screen.getByRole('button', { name: /오늘 피부 부하 한도를 넘음/ }));
    expect(store().tab).toBe('log');
  });

  // 2026-12-28 음식 사진: "상품 스캔"은 먹기 전에 확인(home/EatCard.tsx)의 "바코드로 확인"이 되었다(사진 모델이 없을 때).
  it('바코드로 확인을 누르면 스캔 탭으로 간다', () => {
    mount();
    // 첫 화면에서 베타라 상품이 적다는 것을 미리 알린다(2026-12-21 소비자 관점 검토).
    expect(screen.getByText('베타라 등록된 상품이 아직 적습니다')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '바코드로 확인' }));
    expect(store().tab).toBe('scan');
    expect(store().scanMode).toBe('barcode');
  });

  it('최근 확인한 상품이 없으면 예시 상품을 보여 주고, 누르면 결과를 연다', () => {
    mount();
    const list = screen.getByRole('region', { name: '예시 상품으로 체험하기' });
    fireEvent.click(within(list).getByRole('button', { name: /바나나맛 가공유/ }));
    expect(screen.getByRole('dialog', { name: '바나나맛 가공유 분석 결과' })).toBeTruthy();
  });

  it('최근 확인한 상품이 있으면 그것을 보여 준다', () => {
    useSkinPassStore.setState({ recentProductIds: ['p-maeil-soy'] });
    mount();
    const list = screen.getByRole('region', { name: '최근 확인한 상품' });
    expect(within(list).getAllByRole('button')).toHaveLength(1);
  });

  it('차단 모드에서는 목록이 왜 확인되지 않음인지 알린다', () => {
    useSkinPassStore.setState({ profile: { ...DEFAULT_PROFILE, strictDairyFree: true } });
    mount();
    expect(within(screen.getByRole('region', { name: '예시 상품으로 체험하기' })).getByText(/바코드를 비춘 상품만/)).toBeTruthy();
  });

  it('검색 버튼은 검색 창을 연다', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: '상품·메뉴 이름 또는 바코드 숫자로 찾기' }));
    expect(screen.getByRole('searchbox')).toBeTruthy();
  });

  // 2026-12-25: 아침 체크인을 홈에서 한 번 눌러 끝낸다. 전에는 "체크인하기"를 눌러 피부 로그로 가야 했다.
  it('홈에서 바로 체크인하고, 다시 누르면 바뀌며 하루에 하나만 남는다', () => {
    mount();
    const group = screen.getByRole('group', { name: '오늘 아침 피부는 어떤가요' });
    fireEvent.click(within(group).getByRole('button', { name: '맑음' }));
    expect(store().tab).toBe('home');
    expect(store().checkins).toHaveLength(1);
    expect(store().checkins[0]!.status).toBe('CLEAR');
    expect(within(group).getByRole('button', { name: '맑음' }).getAttribute('aria-pressed')).toBe('true');
    const card = screen.getByRole('region', { name: '오늘 아침 피부는 어떤가요' });
    // 저장했다고 알리고, 분석까지 남은 체크인 수를 알린다(analyzeCorrelation의 remainingCheckins, MIN_CHECKINS 14번 중 1번).
    // 유제품 쉬기 중에는 붙이지 않는다(tests/breakHome.test.tsx). 여기서는 쉬기가 없다.
    expect(within(card).getByRole('status').textContent).toMatch(/체크인을 저장했습니다.*13번 더 하면 분석을 시작합니다/);
    fireEvent.click(within(group).getByRole('button', { name: '홍조' }));
    expect(store().checkins).toHaveLength(1);
    expect(store().checkins[0]!.status).toBe('REDNESS');
    expect(within(group).getByRole('button', { name: '맑음' }).getAttribute('aria-pressed')).toBe('false');
    expect(within(group).getByRole('button', { name: '홍조' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('홈에는 피부 로그로 보내는 "체크인하기" 안내가 없다', () => {
    useSkinPassStore.setState({ onboardedOn: '2026-01-01' });
    mount();
    expect(screen.queryByRole('button', { name: '체크인하기' })).toBeNull();
  });

  it('오늘 기록이 없으면 항목별 막대를 보이지 않고, 있으면 네 항목을 보인다', () => {
    useSkinPassStore.setState({ tab: 'log' });
    mount();
    expect(screen.queryByRole('list', { name: '오늘 항목별 부하' })).toBeNull();
    cleanup();
    useSkinPassStore.setState({ logs: [log(30, 20)] });
    mount();
    const items = within(screen.getByRole('list', { name: '오늘 항목별 부하' })).getAllByRole('listitem');
    expect(items.map((i) => i.textContent)).toEqual([expect.stringContaining('유제품'), expect.stringContaining('당류'), expect.stringContaining('흰쌀·밀가루'), expect.stringContaining('기름·지방')]);
  });

  // 2026-12-28: 홈의 물방울은 유제품 쉬기를 뜻한다. 피부 로그로 가는 버튼은 이번 주 요약 옆에 있다.
  it('홈의 "피부 로그 보기"를 누르면 피부 로그로 간다', () => {
    store().startBreak();
    mount();
    fireEvent.click(screen.getByRole('button', { name: /피부 로그 보기/ }));
    expect(store().tab).toBe('log');
  });

  // 오늘 부하의 물방울은 피부 로그에 있다. 피부 로그에서 검색으로 결과 창을 열어 기록하고 닫으면 그 자리에서 방울이 떨어진다.
  it('결과 창에서 기록하고 피부 로그로 돌아오면 방울이 떨어진다', () => {
    useSkinPassStore.setState({ tab: 'log' });
    mount();
    expect(screen.getByRole('img', { name: /오늘 피부 부하/ }).getAttribute('data-drip')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: '검색' }));
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '바나나맛 가공유' } });
    fireEvent.click(within(screen.getByRole('dialog', { name: '상품과 메뉴 검색' })).getAllByRole('button', { name: /바나나맛 가공유/ })[0]!);
    fireEvent.click(screen.getByRole('button', { name: /오늘 식단에 기록/ }));
    expect(screen.queryByRole('dialog', { name: /분석 결과/ })).toBeNull();
    expect(screen.getByRole('img', { name: /오늘 피부 부하/ }).getAttribute('data-drip')).toBe('true');
  });

  it('다른 탭에서 기록하고 피부 로그로 오면 처음 그릴 때 방울이 떨어지지 않는다', () => {
    useSkinPassStore.setState({ tab: 'home' });
    mount();
    act(() => { store().addLog({ name: '과자', axes: { dairy: 10, sugar: 0, carb: 0, fat: 0 }, totalScore: 10 }); });
    act(() => store().setTab('log'));
    expect(screen.getByRole('img', { name: /오늘 피부 부하/ }).getAttribute('data-drip')).toBe('false');
  });

  it('0pt 음식을 기록해도 안내 글이 "기록하면 차오릅니다"에서 한도 기준으로 바뀐다(부하가 아니라 기록이 있는지로 나눈다)', () => {
    useSkinPassStore.setState({ tab: 'log' });
    mount();
    expect(screen.getByText('먹은 것을 기록하면 물방울이 차오릅니다')).toBeTruthy();
    act(() => { store().addLog({ name: '물', axes: { dairy: 0, sugar: 0, carb: 0, fat: 0 }, totalScore: 0 }); });
    expect(screen.queryByText('먹은 것을 기록하면 물방울이 차오릅니다')).toBeNull();
    expect(screen.getByText('하루 한도 100pt 기준')).toBeTruthy();
  });

  it('서버 정보로 점수만 고쳐져 부하가 늘면 방울을 떨어뜨리지 않고, 화면을 맨 위로 올리지도 않는다', () => {
    useSkinPassStore.setState({ tab: 'log', logs: [log(10, 10)] });
    mount();
    const main = screen.getByRole('main');
    const scrollTo = vi.fn();
    main.scrollTo = scrollTo;
    const id = store().logs[0]!.id;
    act(() => store().updateLog(id, { axes: { dairy: 30, sugar: 0, carb: 0, fat: 0 }, totalScore: 30 }));
    expect(screen.getByRole('img', { name: /오늘 피부 부하/ }).getAttribute('data-drip')).toBe('false');
    expect(scrollTo).not.toHaveBeenCalled();
  });

  // QA-18(2027-01-01): 기록에는 점수만 있어 0점이 들어 있지 않았다는 뜻인지 알 수 없다. "많지 않음"이라고 단정하지 않는다.
  it('항목별 막대는 글자로도 알리고, 숫자와 "많음/적음"은 적지 않는다. 0점을 "없음"이나 "많지 않음"이라고 하지 않는다', () => {
    useSkinPassStore.setState({ tab: 'log', logs: [log(30, 20)] });
    mount();
    const items = within(screen.getByRole('list', { name: '오늘 항목별 부하' })).getAllByRole('listitem');
    expect(items.map((i) => i.textContent)).toEqual(['유제품있음', '당류찾지 못함', '흰쌀·밀가루찾지 못함', '기름·지방찾지 못함']);
    expect(items[0]!.querySelector('.bg-brand.fill-x')).not.toBeNull();
    cleanup();
    // 당류 4g인 다크초콜릿은 0점으로 기록된다. 유제품을 못 찾은 것도 일반 모드에서 "없음"이라고 하지 않는다.
    useSkinPassStore.setState({ logs: [{ ...log(0, 0), axes: { dairy: 0, sugar: 0, carb: 0, fat: 0 } }] });
    mount();
    expect(screen.getByRole('list', { name: '오늘 항목별 부하' }).textContent).toBe('유제품찾지 못함당류찾지 못함흰쌀·밀가루찾지 못함기름·지방찾지 못함');
  });

  it('차단 모드에서 유제품 0은 "없음" 대신 "찾지 못함"이고, 막대는 움직이지 않는다', () => {
    useSkinPassStore.setState({ tab: 'log', logs: [{ ...log(30, 0), axes: { dairy: 0, sugar: 30, carb: 0, fat: 0 } }], profile: { ...DEFAULT_PROFILE, strictDairyFree: true } });
    mount();
    const list = screen.getByRole('list', { name: '오늘 항목별 부하' });
    const items = within(list).getAllByRole('listitem');
    expect(items[0]!.textContent).toBe('유제품찾지 못함');
    expect(items[1]!.textContent).toBe('당류있음');
    expect(list.querySelector('.fill-x')).toBeNull();
  });

  it('부하 상태의 기준: 80% 넘으면 가까움, 꼭 100%면 채움, 100% 넘으면 넘음', () => {
    expect(loadStatus(80, 100).label).toBe('한도까지 여유');
    // 기록이 없으면 여유라고 하지 않는다. 0pt 음식을 기록한 것은 기록이 있는 것이다.
    expect(loadStatus(0, 100, false).label).toBe('아직 기록 없음');
    expect(loadStatus(0, 100, true).label).toBe('한도까지 여유');
    expect(loadStatus(81, 100).label).toBe('한도에 가까움');
    // QA-27(2027-01-01): 꼭 채운 때(100/100)를 "가까움"이라고 하지 않는다. 기록 양을 곱한 점수의 소수 끝자리 차이도 채운 것으로 본다.
    expect(loadStatus(100, 100).label).toBe('한도를 채움');
    expect(loadStatus(80, 80).label).toBe('한도를 채움');
    expect(loadStatus(0.1 + 0.2, 0.3).label).toBe('한도를 채움');
    expect(loadStatus(99, 100).label).toBe('한도에 가까움');
    expect(loadStatus(101, 100).label).toBe('한도를 넘음');
  });
});

// QA-02: 앱에 내장되지 않고 서버(D1)에만 있는 상품도 최근 목록에 나와야 한다(lib/useRecentProducts.ts).
describe('서버에만 있는 상품의 최근 목록', () => {
  const base = PRODUCTS.find((p) => p.id === 'p-maeil-soy')!;
  const server = (id: string, name: string): Product => ({ ...base, id, name, barcode: null });
  const products: Record<string, Product> = { 'd1-a': server('d1-a', '서버 전용 과자'), 'd1-b': server('d1-b', '서버 전용 음료') };
  // 서버의 상품 조회를 흉내 낸다. down에 든 ID는 연결이 끊긴 것처럼 실패한다.
  const serve = (down: Set<string> = new Set()) => {
    const fetchMock = vi.fn(async (url: string) => {
      const id = decodeURIComponent(String(url).match(/\/api\/products\/id\/(.+)$/)?.[1] ?? '');
      if (!id || down.has(id)) throw new TypeError('offline');
      const product = products[id];
      return product ? Response.json({ product, alternatives: [] }) : Response.json({ message: '없음' }, { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  };
  const productCalls = (fetchMock: ReturnType<typeof serve>) => fetchMock.mock.calls.filter(([url]) => String(url).includes('/api/products/id/'));
  const names = (list: HTMLElement) => within(list).getAllByRole('button').map((b) => b.textContent ?? '');

  it('서버에서 조회해 저장된 순서대로 보이고, 우유 판정은 목록 규칙(확인되지 않음)을 따른다', async () => {
    serve();
    useSkinPassStore.setState({ recentProductIds: ['d1-a', 'p-maeil-soy', 'd1-b'], profile: { ...DEFAULT_PROFILE, strictDairyFree: true } });
    mount();
    const list = screen.getByRole('region', { name: '최근 확인한 상품' });
    await within(list).findByText('서버 전용 음료');
    const rows = names(list);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toContain('서버 전용 과자');
    expect(rows[1]).toContain(base.name);
    expect(rows[2]).toContain('서버 전용 음료');
    // 바코드를 비춘 것이 아니므로 "우유 표시 없음"으로 보이지 않는다.
    expect(rows[0]).toContain('확인되지 않음');
    expect(rows.join('')).not.toContain('우유 표시 없음');
    // 상품 내용은 기기에 저장하지 않는다.
    expect(localStorage.getItem('skinpass') ?? '').not.toContain('서버 전용');
    expect(JSON.stringify(localStorage)).not.toContain('서버 전용');
  });

  it('불러오지 못한 항목만 빠지고, 다시 시도하면 채워진다', async () => {
    const down = new Set(['d1-a']);
    serve(down);
    useSkinPassStore.setState({ recentProductIds: ['d1-a', 'p-maeil-soy', 'd1-b'] });
    mount();
    const list = screen.getByRole('region', { name: '최근 확인한 상품' });
    await within(list).findByText('서버 전용 음료');
    expect(await within(list).findByText(/상품 1개를 불러오지 못했습니다/)).toBeTruthy();
    expect(names(list).filter((n) => !n.includes('다시 시도'))).toHaveLength(2);
    down.clear();
    fireEvent.click(within(list).getByRole('button', { name: '다시 시도' }));
    await within(list).findByText('서버 전용 과자');
    expect(names(list)[0]).toContain('서버 전용 과자');
    expect(within(list).queryByText(/불러오지 못했습니다/)).toBeNull();
  });

  it('모두 못 불러와도 예시 상품으로 바꾸지 않는다', async () => {
    serve(new Set(['d1-a']));
    useSkinPassStore.setState({ recentProductIds: ['d1-a'] });
    mount();
    expect(screen.queryByRole('region', { name: '예시 상품으로 체험하기' })).toBeNull();
    const list = screen.getByRole('region', { name: '최근 확인한 상품' });
    expect(within(list).getByText(/불러오는 중/)).toBeTruthy();
    expect(await within(list).findByText(/불러오지 못했습니다/)).toBeTruthy();
    expect(within(list).queryByText(/바나나맛 가공유/)).toBeNull();
  });

  it('서버에서 지워진 상품(404)은 실패로 세지 않고 조용히 빠지며, 다시 묻지 않는다', async () => {
    const fetchMock = serve(new Set(['d1-a']));
    useSkinPassStore.setState({ recentProductIds: ['d1-gone', 'd1-b', 'd1-a'] });
    mount();
    const list = screen.getByRole('region', { name: '최근 확인한 상품' });
    await within(list).findByText('서버 전용 음료');
    // 연결 실패(d1-a)만 실패로 센다.
    expect(await within(list).findByText(/상품 1개를 불러오지 못했습니다/)).toBeTruthy();
    expect(names(list).filter((n) => !n.includes('다시 시도'))).toHaveLength(1);
    const goneCalls = () => productCalls(fetchMock).filter(([url]) => String(url).endsWith('/d1-gone')).length;
    expect(goneCalls()).toBe(1);
    fireEvent.click(within(list).getByRole('button', { name: '다시 시도' }));
    await within(list).findByText(/상품 1개를 불러오지 못했습니다/);
    expect(goneCalls()).toBe(1);
    // 저장소의 ID는 지우지 않는다.
    expect(store().recentProductIds).toEqual(['d1-gone', 'd1-b', 'd1-a']);
  });

  it('최근 상품이 모두 서버에서 지워졌으면 예시 상품을 보여 준다', async () => {
    serve();
    useSkinPassStore.setState({ recentProductIds: ['d1-gone', 'd1-gone2'] });
    mount();
    expect(await screen.findByRole('region', { name: '예시 상품으로 체험하기' })).toBeTruthy();
    expect(screen.queryByText(/불러오지 못했습니다/)).toBeNull();
  });

  it('내장 상품만 있으면 서버에 묻지 않는다', () => {
    const fetchMock = serve();
    useSkinPassStore.setState({ recentProductIds: ['p-maeil-soy', 'p-shin-black'] });
    mount();
    fireEvent.click(screen.getByRole('button', { name: '상품·메뉴 이름 또는 바코드 숫자로 찾기' }));
    expect(productCalls(fetchMock)).toHaveLength(0);
  });

  it('검색 창의 최근 목록에도 보이고, 누르면 결과를 열며 다시 조회한다', async () => {
    const fetchMock = serve();
    useSkinPassStore.setState({ recentProductIds: ['d1-a'] });
    mount();
    await within(screen.getByRole('region', { name: '최근 확인한 상품' })).findByText('서버 전용 과자');
    fireEvent.click(screen.getByRole('button', { name: '상품·메뉴 이름 또는 바코드 숫자로 찾기' }));
    const sheet = screen.getByRole('dialog', { name: '상품과 메뉴 검색' });
    const before = productCalls(fetchMock).length;
    fireEvent.click(within(sheet).getByRole('button', { name: /서버 전용 과자/ }));
    expect(await screen.findByRole('dialog', { name: '서버 전용 과자 분석 결과' })).toBeTruthy();
    // 오래된 목록 정보로 판정하지 않도록 열 때 다시 조회한다(App의 showProduct).
    expect(productCalls(fetchMock).length).toBeGreaterThan(before);
  });
});
