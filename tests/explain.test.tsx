// @vitest-environment jsdom
// 점수의 뜻과 "확인되지 않음"의 이유를 알리는 안내(고객 불편 분석 3번).
// 판정 조건은 바꾸지 않고 이유 문구만 나눈다. 판정 자체는 tests/dairyVerdict.test.ts가 지킨다.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, test, vi } from 'vitest';
import { App } from '../src/client/App.tsx';
import { ResultDrawer } from '../src/client/components/result/ResultDrawer.tsx';
import { axisLevel } from '../src/client/lib/format.ts';
import { reasonLine } from '../src/client/lib/reason.ts';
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

const drawer = (p: Product, { byBarcode = true, profile = DEFAULT_PROFILE, alternatives = [] as Product[] } = {}) => {
  useSkinPassStore.setState({ profile });
  render(<ResultDrawer inspection={{ key: p.id, payload: toPayload(p), alternatives, sourceNote: null, freshness: null, product: p, byBarcode }} trigger={null} onClose={() => {}} onLogged={() => {}} onProduct={() => {}} />);
  return screen.getByRole('dialog');
};

describe('결과 화면의 점수 안내', () => {
  // 2026-12-28: 배점에 출처가 없어 "낮을수록 피부 부담이 적습니다"라고 단정하지 않는다.
  it('피부 부하가 무엇인지 알리고, 건강한 식품인지와는 다르다고 말한다', () => {
    const d = drawer(base);
    expect(within(d).getByText(/건강한 식품인지와는 다릅니다\.$/)).toBeTruthy();
    expect(d.textContent).not.toContain('낮을수록 피부 부담이 적습니다');
  });
  it('겉에는 등급과 말만 보이고, 숫자는 접힌 자세히 보기 안에 어림값 설명과 함께 둔다', () => {
    const d = drawer(PRODUCTS.find((p) => p.id === 'p-type-banana-milk')!);
    const details = within(d).getByText('점수 자세히 보기').closest('details')!;
    expect(details.open).toBe(false);
    for (const text of ['유제품29 / 35', '당류28 / 35', '흰쌀·밀가루0 / 20', '기름·지방0 / 20', '유제품과 당이 함께 많음+15', '총점72 / 100', '연구로 정해진 값이 아니라']) expect(details.textContent).toContain(text);
    details.remove();
    // 2026-12-28부터 등급 이름 대신 많이 든 성분이 크게 한 번 보인다.
    expect(within(d).getAllByText('유제품, 당류가 많습니다')).toHaveLength(1);
    expect(d.textContent).not.toMatch(/부담 (낮음|높음)/);
    expect(d.textContent).toContain('이 앱이 정한 어림 기준');
    // 맨 아래의 "오늘 합계 72 / 100pt"와 기록 버튼은 하루 한도가 pt라서 숫자로 남긴다.
    expect(d.textContent!.replace(/기록하면 오늘 합계.*$/, '')).not.toMatch(/72|\/ ?35|\+15|시너지/);
    expect(within(d).getByRole('list', { name: '항목별 부하' }).textContent).toMatch(/유제품많음.*당류많음.*흰쌀·밀가루찾지 못함.*기름·지방찾지 못함/);
  });
  // 2026-12-31: 0점을 모두 "없음"이라고 적어, 설탕이 든 다크초콜릿(4g)과 바나나가 "당류 없음"으로 나왔다.
  // "없음"은 0g 표시처럼 근거가 있을 때만, 조금이라도 찾았으면 "적음", 못 찾았으면 "찾지 못함"이다.
  describe('0점인 항목의 말', () => {
    const word = (p: Product, axis: string, profile = DEFAULT_PROFILE) => {
      const row = [...within(drawer(p, { profile })).getByRole('list', { name: '항목별 부하' }).querySelectorAll('li')].find((li) => li.textContent!.startsWith(axis))!;
      return row.querySelector('.font-semibold')!.textContent;
    };
    it.each([
      ['설탕이 든 다크초콜릿(당류 4g)', {}, '적음'],
      ['원재료에는 없고 영양성분표에 당류 1.8g', { rawIngredients: '대두', sugarG: 1.8 }, '적음'],
      ['영양성분표에 당류 0g', { rawIngredients: '대두', sugarG: 0 }, '없음'],
      ['0g이지만 원재료에 설탕', { sugarG: 0 }, '적음'],
      ['당류 값을 모름', { rawIngredients: '바나나', sugarG: null }, '찾지 못함'],
    ] as [string, Partial<Product>, string][])('%s', (_, patch, expected) => expect(word(make(patch), '당류')).toBe(expected));
    it('못 찾은 유제품은 일반 모드에서도 "없음"이 아니다. 차단 모드에서 포장지로 확인했을 때만 "없음"이다', () => {
      expect(word(base, '유제품')).toBe('찾지 못함');
      cleanup();
      expect(word(make({ verifiedOn: todayIso() }), '유제품', strict)).toBe('없음');
    });
    it('내장 상품: 당류가 들었는데 "없음"인 것이 없다', () => {
      for (const p of PRODUCTS.filter((x) => (x.sugarG ?? 0) > 0)) { expect([p.name, word(p, '당류')]).not.toEqual([p.name, '없음']); cleanup(); }
    });
  });
  test.each([[0.01, '적음'], [0.39, '적음'], [0.4, '보통'], [0.69, '보통'], [0.7, '많음'], [1, '많음']])('상한의 %f이면 %s', (ratio, label) => expect(axisLevel(ratio).label).toBe(label));
  test.each([['some', '적음'], ['none', '없음'], ['unknown', '찾지 못함']] as const)('0점의 까닭이 %s이면 %s', (zero, label) => expect(axisLevel(0, zero).label).toBe(label));
  // QA-18, QA-19(2027-01-01): 뒤쪽에만 있는 흰쌀·밀가루는 양을 모르니 "많음"과 빨간 막대 대신 "들어 있음"과 회색 막대, 점수 없는 앞쪽 기름은 "앞쪽에 있음"이다.
  it('뒤쪽에만 있으면 들어 있음, 점수 없는 앞쪽 기름은 앞쪽에 있음', () => {
    expect(axisLevel(0.7, 'some', 'later')).toEqual({ label: '들어 있음', bar: 'bg-ink-muted' });
    expect(axisLevel(0.4, 'some', 'later')).toEqual({ label: '들어 있음', bar: 'bg-ink-muted' });
    expect(axisLevel(0, 'some', 'front')).toEqual({ label: '앞쪽에 있음', bar: '' });
    expect(axisLevel(0.5, 'some', 'front')).toEqual({ label: '보통', bar: 'bg-caution' });
  });
  it('게맛살과 마요네즈의 막대: 말과 막대 색이 어긋나지 않는다', () => {
    const rows = (id: string) => Object.fromEntries(within(within(drawer(PRODUCTS.find((x) => x.id === id)!)).getByRole('list', { name: '항목별 부하' })).getAllByRole('listitem')
      .map((li) => [li.firstElementChild!.firstElementChild!.textContent, [li.firstElementChild!.lastElementChild!.textContent, li.querySelector('[aria-hidden] > div')!.className.match(/bg-[a-z-]+/)?.[0] ?? '']]));
    expect(rows('p-type-crab-stick')['흰쌀·밀가루']).toEqual(['들어 있음', 'bg-ink-muted']);
    cleanup();
    expect(rows('p-type-mayonnaise')['기름·지방']).toEqual(['앞쪽에 있음', '']);
    cleanup();
    const d = drawer(PRODUCTS.find((x) => x.id === 'p-type-crab-stick')!);
    expect(d.querySelector('.text-hero')!.textContent).toBe('흰쌀·밀가루가 들어 있습니다');
    expect(d.textContent).not.toContain('많습니다');
  });
  it('차단 모드에서는 우유 판정만 크게 보이고 피부 부하는 색 없이 작게 보인다', () => {
    const d = drawer(make({ milkOnLabel: null, verifiedOn: null }), { profile: strict });
    const big = [...d.querySelectorAll('.text-hero')];
    expect(big.map((e) => e.textContent)).toEqual(['확인되지 않음']);
    expect(d.querySelector('.text-clean, .border-clean-line')).toBeNull();
    // 판정 아래에는 등급 대신 유제품을 뺀 세 항목을 색 없이 작게 보인다(lib/reason.ts의 otherAxesLine).
    // 다크초콜릿 85%는 카카오버터가 두 번째다. 0점을 "많지 않습니다"라고 단정하지 않고 앞쪽 기름은 사실만 말한다(QA-18, 2027-01-01).
    expect(within(d).getByText('당류, 흰쌀·밀가루에서 많이 든 것을 찾지 못했습니다. 기름이 앞쪽에 있습니다(카카오버터)').className).toContain('text-ink-secondary');
    expect(d.textContent).not.toMatch(/부담 (낮음|높음)/);
    // 유제품 0점을 "없음"이라고 하면 우유가 없다는 말로 읽힌다.
    expect(within(d).getByRole('list', { name: '항목별 부하' }).textContent).toMatch(/^유제품찾지 못함/);
  });
  it('항목 막대는 일반 모드에서만 차오르고(.fill-x), 차단 모드에서는 움직이지 않는다(판정이 바로 보이게)', () => {
    const milk = PRODUCTS.find((p) => p.id === 'p-type-banana-milk')!;
    expect(within(drawer(milk)).getByRole('list', { name: '항목별 부하' }).querySelectorAll('.fill-x').length).toBeGreaterThan(0);
    cleanup();
    expect(within(drawer(milk, { profile: strict })).getByRole('list', { name: '항목별 부하' }).querySelectorAll('.fill-x')).toHaveLength(0);
  });
  // 2026-12-25: 판정 상자에 등급 다음으로 이유 한 줄(lib/reason.ts)을 보인다. 긴 설명은 접는다.
  it('일반 모드의 판정 상자에는 등급 아래 이유 한 줄이 보인다', () => {
    const d = drawer(PRODUCTS.find((p) => p.id === 'p-type-banana-milk')!);
    expect(within(d).getByText('유제품, 당류가 많습니다')).toBeTruthy();
  });
  // 2026-12-28: 차단 모드에도 유제품을 뺀 세 항목의 한 줄(otherAxesLine)은 보인다. 유제품을 말하는 이유 한 줄과 "찾지 못했습니다"는 여전히 보이지 않는다.
  it('차단 모드에서는 유제품을 말하는 이유 한 줄을 보이지 않는다(우유가 없다는 말로 읽히지 않게)', () => {
    const reasonPattern = /유제품(, [^.]*?)?(이|가) (많습니다|보통으로 들어 있습니다)|많이 든 항목을 찾지 못했습니다|유제품은 찾지 못했습니다/;
    for (const p of [PRODUCTS.find((x) => x.id === 'p-type-banana-milk')!, make({ milkOnLabel: null, verifiedOn: null }), make({ verifiedOn: todayIso() }), base]) {
      const d = drawer(p, { profile: strict });
      expect([p.id, reasonPattern.test(d.textContent ?? '')]).toEqual([p.id, false]);
      cleanup();
    }
  });
  it('어림 기준이라는 안내는 접지 않고, 피부 부하의 뜻은 접힌 설명 안에 둔다', () => {
    const d = drawer(base);
    const rough = within(d).getByText(/이 앱이 정한 어림 기준이니 참고로만 보세요/);
    expect(rough.closest('details')).toBeNull();
    const meaning = within(d).getByText(/건강한 식품인지와는 다릅니다/).closest('details');
    expect(meaning).not.toBeNull();
    expect(meaning!.open).toBe(false);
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

// 2026-12-28: 결과 창은 "부담 낮음" 같은 등급 대신 많이 든 성분을 먼저 보인다. 등급이 낮다는 것이 건강한 식품이라는 뜻으로 읽혔다.
describe('등급 대신 성분', () => {
  const spam = PRODUCTS.find((p) => p.id === 'p-spam')!;
  const emong = PRODUCTS.find((p) => p.id === 'p-choco-emong')!;
  it('일반 모드의 큰 글자는 이유 한 줄의 문장이다', () => {
    for (const p of [spam, emong, PRODUCTS.find((x) => x.id === 'p-type-cola')!]) {
      const d = drawer(p);
      expect([...d.querySelectorAll('.text-hero')].map((e) => e.textContent)).toEqual([reasonLine(analyzeProduct(p, DEFAULT_PROFILE))]);
      cleanup();
    }
  });
  it('스팸 결과에는 부담 낮음이 없고, 건강한 식품인지 알려 주는 결과가 아니라고 말한다', () => {
    const d = drawer(spam, { alternatives: [spam] });
    expect(d.textContent).not.toContain('부담 낮음');
    expect(within(d).getByText(/건강한 식품인지 알려 주는 결과가 아닙니다/)).toBeTruthy();
    // 많이 든 것이 없어도 초록(검수 색)으로 보이지 않는다.
    expect(d.querySelector('.text-hero')!.className).not.toMatch(/clean/);
  });
  it('유제품을 못 찾으면 없다는 뜻이 아니라고 말하고, 찾으면 말하지 않는다', () => {
    const notice = '유제품은 찾지 못했습니다. 없다는 뜻이 아니니 포장지의 알레르기 표시를 확인하세요.';
    expect(within(drawer(spam)).getByText(notice)).toBeTruthy();
    cleanup();
    expect(within(drawer(emong)).queryByText(notice)).toBeNull();
  });
  it('유제품이 조금 들어 큰 문장에 유제품이 없으면, 바로 아래에 유제품이 들어 있다고 적는다', () => {
    // 신라면 블랙: 유제품 15/35(0.43, 보통)이지만 흰쌀·밀가루가 많아 큰 문장에는 유제품이 없다. 까르보불닭볶음면도 같다.
    for (const id of ['p-shin-black', 'p-buldak-carbo']) {
      const p = PRODUCTS.find((x) => x.id === id)!;
      const d = drawer(p);
      const big = d.querySelector('.text-hero')!;
      expect([id, big.textContent]).toEqual([id, '흰쌀·밀가루가 많습니다']);
      const next = big.nextElementSibling!;
      expect([id, next.textContent, next.className.includes('font-semibold')]).toEqual([id, '유제품이 들어 있습니다.', true]);
      expect(d.textContent).not.toContain('유제품은 찾지 못했습니다');
      cleanup();
    }
  });
  it('큰 문장에 이미 유제품이 있으면 되풀이하지 않는다', () => {
    const d = drawer(emong);
    expect(d.querySelector('.text-hero')!.textContent).toBe('유제품, 당류가 많습니다');
    expect(within(d).queryByText('유제품이 들어 있습니다.')).toBeNull();
  });
  it('차단 모드에서는 유제품이 들어 있다는 줄을 따로 보이지 않는다(우유 판정이 한다)', () => {
    const d = drawer(PRODUCTS.find((x) => x.id === 'p-shin-black')!, { profile: strict });
    expect(within(d).queryByText('유제품이 들어 있습니다.')).toBeNull();
  });
  it('대체품 제목과 어림 안내', () => {
    const d = drawer(emong, { alternatives: [spam] });
    expect(within(d).getByRole('heading', { name: '대신 고를 만한 상품' })).toBeTruthy();
    expect(within(d).getByText('많고 적음은 이 앱이 정한 어림 기준이니 참고로만 보세요.')).toBeTruthy();
    // 대체품 줄의 표시도 등급 이름이 아니다.
    expect(d.textContent).not.toMatch(/부담 (낮음|높음)/);
  });
  it('차단 모드의 판정 글자와 차단 띠, 확인되지 않음 안내는 그대로다', () => {
    const blocked = drawer(emong, { profile: strict });
    expect([...blocked.querySelectorAll('.text-hero')].map((e) => e.textContent)).toEqual(['유제품 차단']);
    expect(blocked.querySelector('.bg-high')).not.toBeNull();
    expect(within(blocked).getByText('당류가 많습니다').className).toContain('text-ink-secondary');
    cleanup();
    const unknown = drawer(make({ milkOnLabel: null, verifiedOn: null }), { profile: strict });
    expect([...unknown.querySelectorAll('.text-hero')].map((e) => e.textContent)).toEqual(['확인되지 않음']);
    expect(within(unknown).getByText('우유 여부가 확인되지 않았습니다')).toBeTruthy();
    expect(unknown.textContent).not.toContain('유제품은 찾지 못했습니다');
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
