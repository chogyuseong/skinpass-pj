// @vitest-environment jsdom
// 점수의 뜻과 "확인되지 않음"의 이유를 알리는 안내(고객 불편 분석 3번).
// 판정 조건은 바꾸지 않고 이유 문구만 나눈다. 판정 자체는 tests/dairyVerdict.test.ts가 지킨다.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/client/App.tsx';
import { ResultDrawer } from '../src/client/components/result/ResultDrawer.tsx';
import { useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';
import { PRODUCTS } from '../src/shared/data/seedData.ts';
import { dairyVerdict } from '../src/shared/engine/dairyVerdict.ts';
import { analyzeProduct, toPayload } from '../src/shared/engine/productAnalysis.ts';
import { DEFAULT_PROFILE, type Product, type SkinProfile } from '../src/shared/types/domain.ts';

const TODAY = '2026-12-10';
const strict: SkinProfile = { ...DEFAULT_PROFILE, strictDairyFree: true };
const base = PRODUCTS.find((p) => p.id === 'p-dark-choco')!;
const make = (patch: Partial<Product> = {}): Product => ({ ...base, barcode: '8801000000005', milkOnLabel: false, verifiedOn: '2026-12-01', ...patch });
const reason = (p: Product | null, byBarcode = true) => dairyVerdict(analyzeProduct(p ?? base, strict), p, { profile: strict, byBarcode, today: TODAY });

describe('확인되지 않음의 이유', () => {
  it('등록된 상품이 아니면 그렇게 말한다', () => expect(reason(null)).toEqual({ status: 'unverified', reason: expect.stringContaining('등록된 상품이 아니') }));
  it('아직 확인하지 않은 상품', () => expect(reason(make({ milkOnLabel: null, verifiedOn: null }))).toEqual({ status: 'unverified', reason: expect.stringContaining('아직 포장지 확인을 마치지 않은') }));
  it('확인을 한 번만 한 상품도 마치지 않은 것으로 말한다', () => expect(reason(make({ verifiedOn: null })).reason).toContain('아직 포장지 확인을 마치지 않은'));
  it('오래된 확인은 날짜와 함께 다시 확인해야 한다고 말한다', () => {
    const v = reason(make({ verifiedOn: '2026-01-01' }));
    expect(v.status).toBe('unverified');
    expect(v.reason).toContain('2026-01-01');
    expect(v.reason).toContain('다시 확인');
  });
  it('검색으로 열면 바코드를 비추라고 말한다', () => expect(reason(make(), false).reason).toContain('바코드를 비추면'));
  it('판정은 그대로다', () => expect(reason(make()).status).toBe('absent'));
});

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
  localStorage.clear();
  useSkinPassStore.getState().resetAll();
  useSkinPassStore.setState({ onboarded: true });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const drawer = (p: Product, { byBarcode = true, profile = DEFAULT_PROFILE } = {}) => {
  useSkinPassStore.setState({ profile });
  render(<ResultDrawer inspection={{ key: p.id, payload: toPayload(p), alternatives: [], sourceNote: null, freshness: null, product: p, byBarcode }} trigger={null} onClose={() => {}} onLogged={() => {}} onProduct={() => {}} />);
  return screen.getByRole('dialog');
};

describe('결과 화면의 점수 안내', () => {
  it('피부 부하가 무엇이고 낮을수록 좋다고 알린다', () => {
    const d = drawer(base);
    expect(within(d).getByText(/낮을수록 피부 부담이 적습니다/)).toBeTruthy();
  });
  it('기록하면 오늘 합계가 얼마가 되는지 하루 한도와 함께 보여 준다', () => {
    const score = analyzeProduct(base, DEFAULT_PROFILE).totalScore;
    useSkinPassStore.setState({ logs: [{ id: 'a', name: '앞서 먹은 것', consumedAt: new Date().toISOString(), totalScore: 30, axes: { dairy: 0, sugar: 30, carb: 0, fat: 0 } }] });
    const d = drawer(base);
    expect(within(d).getByText(`기록하면 오늘 합계 ${30 + score} / 100pt`)).toBeTruthy();
  });
  it('한도를 넘으면 넘는다고 알린다', () => {
    useSkinPassStore.setState({ logs: [{ id: 'a', name: '앞서 먹은 것', consumedAt: new Date().toISOString(), totalScore: 100, axes: { dairy: 35, sugar: 35, carb: 15, fat: 15 } }] });
    // 0점 상품은 더해도 넘지 않으므로 점수가 있는 상품을 쓴다.
    const d = drawer(PRODUCTS.find((p) => p.id === 'p-honey-butter')!);
    expect(within(d).getByText(/하루 한도를 넘습니다/)).toBeTruthy();
  });
});

describe('확인되지 않음을 설명한다', () => {
  it('왜 사람이 확인한 상품만 우유 표시 없음으로 보여 주는지 알린다', () => {
    const d = drawer(make({ milkOnLabel: null, verifiedOn: null }), { profile: strict });
    expect(within(d).getByText(/원재료 글자만으로는 우유를 놓칠 수 있어/)).toBeTruthy();
  });
  it('신고한 뒤에는 신고 때문에 확인되지 않음이라고 말한다', () => {
    const d = drawer(make({ verifiedOn: todayIso() }), { profile: strict });
    fireEvent.click(within(d).getByRole('button', { name: '포장지와 달라요' }));
    expect(within(d).getByText(/신고가 있어 다시 확인할 때까지/)).toBeTruthy();
  });
});

describe('목록의 확인되지 않음', () => {
  const mount = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } })}><App /></QueryClientProvider>);
  it('차단 모드의 예시 목록에서 왜 확인되지 않음인지 알린다', () => {
    // 앱은 홈부터 열린다(2026-12-09). 예시 목록 창은 스캔 화면에 있다.
    useSkinPassStore.setState({ profile: strict, tab: 'scan' });
    mount();
    fireEvent.click(screen.getByRole('button', { name: '예시 상품으로 바로 체험' }));
    expect(within(screen.getByRole('dialog')).getByText(/바코드를 비춘 상품만/)).toBeTruthy();
  });
  it('차단 모드의 검색 목록에서도 알린다', () => {
    useSkinPassStore.setState({ profile: strict });
    mount();
    fireEvent.click(screen.getByRole('button', { name: '검색' }));
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '초콜릿' } });
    expect(within(screen.getByRole('dialog')).getByText(/바코드를 비춘 상품만/)).toBeTruthy();
  });
  it('차단 모드가 아니면 알리지 않는다', () => {
    useSkinPassStore.setState({ tab: 'scan' });
    mount();
    fireEvent.click(screen.getByRole('button', { name: '예시 상품으로 바로 체험' }));
    expect(within(screen.getByRole('dialog')).queryByText(/바코드를 비춘 상품만/)).toBeNull();
  });
});

function todayIso() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
}
