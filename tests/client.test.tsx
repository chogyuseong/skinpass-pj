// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, test, vi } from 'vitest';
import { App } from '../src/client/App.tsx';
import { createBarcodeGate } from '../src/client/components/scanner/barcodeGate.ts';
import { fetchProduct, lookupBarcode, scanLabel } from '../src/client/lib/api.ts';
import { dayLabel } from '../src/client/lib/format.ts';
import * as imageCompress from '../src/client/lib/imageCompress.ts';
import { fitWithin } from '../src/client/lib/imageCompress.ts';
import { buildPreview } from '../src/client/lib/previewData.ts';
import { restore, todayLoad, useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';
import { analyzeCorrelation } from '../src/shared/engine/correlationEngine.ts';
import { cleanOnly, toPayload } from '../src/shared/engine/productAnalysis.ts';
import { PRODUCTS } from '../src/shared/data/seedData.ts';
import { DEFAULT_PROFILE, type SkinStatus } from '../src/shared/types/domain.ts';

vi.mock('../src/client/lib/imageCompress.ts', async (original) => ({ ...(await original<typeof imageCompress>()), compressImage: vi.fn() }));
const compress = vi.mocked(imageCompress.compressImage);
const store = () => useSkinPassStore.getState();
const AXES = { dairy: 29, sugar: 0, carb: 0, fat: 0 };
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
  localStorage.clear();
  store().resetAll();
  store().setTab('scan');
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals(); Reflect.deleteProperty(navigator, 'mediaDevices'); });

const mount = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } })}><App /></QueryClientProvider>);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const openSample = (name: RegExp) => { click('예시 상품으로 바로 체험'); fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name })); };

describe('저장소', () => {
  it('기록하고 되돌린다', () => {
    store().addLog({ name: 'a', axes: AXES, totalScore: 29 });
    expect(todayLoad(store().logs)).toBe(29);
    store().toast!.undo!();
    expect(store().logs).toEqual([]);
  });
  it('삭제를 되돌리면 원래 시각 그대로 돌아온다', () => {
    store().addLog({ name: 'a', axes: AXES, totalScore: 29 });
    const before = store().logs;
    store().removeLog(before[0]!.id);
    expect(store().logs).toEqual([]);
    store().toast!.undo!();
    expect(store().logs).toEqual(before);
  });
  it('하루 체크인은 하나만 남는다', () => {
    (['CLEAR', 'REDNESS'] as SkinStatus[]).forEach((s) => store().checkIn(s));
    expect(store().checkins.map((c) => c.status)).toEqual(['REDNESS']);
  });
  it('어제 기록은 오늘 부하에 넣지 않는다', () =>
    expect(todayLoad([{ id: '1', name: '', consumedAt: new Date(2026, 10, 29, 23, 59).toISOString(), axes: AXES, totalScore: 29 }], new Date(2026, 10, 30, 0, 1))).toBe(0));
  test.each([[null], ['x'], [{ profile: { dailyLoadBudget: 999 }, logs: 'x' }]])('손상된 값 %j은 기본값으로 복구한다', (saved) =>
    expect(restore(saved)).toEqual({ profile: DEFAULT_PROFILE, logs: [], checkins: [], recentProductIds: [] }));
  it('손상된 기록만 버린다', () => {
    const good = { id: '1', name: 'a', consumedAt: '2026-11-01T00:00:00Z', axes: AXES, totalScore: 29 };
    expect(restore({ logs: [good, { ...good, axes: null }, { ...good, consumedAt: 'x' }] }).logs).toEqual([good]);
  });
  it('프로필의 한 값이 잘못돼도 유제품 차단은 유지한다', () =>
    expect(restore({ profile: { strictDairyFree: true, dailyLoadBudget: 90 } }).profile).toEqual({ ...DEFAULT_PROFILE, strictDairyFree: true }));
  it('다른 탭에서 켠 유제품 차단을 이어받는다', async () => {
    localStorage.setItem('skinpass', JSON.stringify({ state: { profile: { ...DEFAULT_PROFILE, strictDairyFree: true } }, version: 1 }));
    window.dispatchEvent(new StorageEvent('storage', { key: 'skinpass' }));
    await waitFor(() => expect(store().profile.strictDairyFree).toBe(true));
  });
  it('다른 탭의 변경 알림이 오기 전에 저장해도 덮어쓰지 않는다', () => {
    localStorage.setItem('skinpass', JSON.stringify({ state: { profile: { ...DEFAULT_PROFILE, strictDairyFree: true } }, version: 1 }));
    store().updateProfile({ dailyLoadBudget: 80 });
    expect(store().profile).toMatchObject({ strictDairyFree: true, dailyLoadBudget: 80 });
    localStorage.setItem('skinpass', JSON.stringify({ state: { profile: { ...DEFAULT_PROFILE, strictDairyFree: true, skinType: 'NORMAL' } }, version: 1 }));
    store().addRecent('p-americano');
    expect(store().profile.skinType).toBe('NORMAL');
    expect(store().profile.strictDairyFree).toBe(true);
    expect(JSON.parse(localStorage.getItem('skinpass')!).state.profile.strictDairyFree).toBe(true);
  });
  test.each([['알림 닫기', () => store().dismissToast()], ['탭 이동', () => store().setTab('log')], ['알림', () => store().showToast('a')]])(
    '%s이 다른 탭의 차단 설정을 덮어쓰지 않는다', (_, action) => {
      localStorage.setItem('skinpass', JSON.stringify({ state: { profile: { ...DEFAULT_PROFILE, strictDairyFree: true } }, version: 1 }));
      action();
      expect(JSON.parse(localStorage.getItem('skinpass')!).state.profile.strictDairyFree).toBe(true);
    });
  it('저장 공간이 없어도 멈추지 않고 알린다', async () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    expect(() => store().addLog({ name: 'a', axes: AXES, totalScore: 29 })).not.toThrow();
    await Promise.resolve();
    expect(store().toast?.message).toContain('저장하지 못했습니다');
    spy.mockRestore();
  });
  it('차단 설정을 기기에 저장한다', () => {
    store().updateProfile({ strictDairyFree: true });
    expect(JSON.parse(localStorage.getItem('skinpass')!).state.profile.strictDairyFree).toBe(true);
  });
});

describe('보조 함수', () => {
  test.each([[4000, 3000, 1280, 960], [3000, 4000, 960, 1280], [800, 600, 800, 600], [10000, 1, 1280, 1]])('%ix%i -> %ix%i', (w, h, width, height) =>
    expect(fitWithin(w, h)).toEqual({ width, height }));
  it('날짜 이름', () => expect(['2026-11-30', '2026-11-29', '2026-11-03'].map((k) => dayLabel(k, new Date(2026, 10, 30)))).toEqual(['오늘', '어제', '11월 3일']));
  it('예시 기록은 유제품을 1순위로 보여준다', () => {
    const { logs, checkins } = buildPreview();
    expect(analyzeCorrelation(logs, checkins).topTrigger?.axis).toBe('dairy');
  });
});

describe('API 연결', () => {
  it('오프라인에서도 등록된 바코드를 찾는다', async () =>
    expect((await lookupBarcode('8801037006391')).hit.product.id).toBe('p-maxim-mocha'));
  it('내장 상품은 서버를 기다리지 않는다', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    expect((await lookupBarcode('8801037006391')).hit.product.id).toBe('p-maxim-mocha');
  });
  it('서버에 더 새로운 정보가 있으면 그것을 쓴다', async () => {
    const product = { ...PRODUCTS[2]!, name: '새 이름' };
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ product, alternatives: [] })));
    expect((await (await lookupBarcode('8801037006391')).refresh!())?.product.name).toBe('새 이름');
  });
  test.each([['빠진 필드', { product: { id: 'x' }, alternatives: [] }], ['대체품 누락', { product: PRODUCTS[0] }], ['HTML', null]])('%s 응답은 최신 정보로 쓰지 않는다', async (_, body) => {
    vi.stubGlobal('fetch', vi.fn(async () => (body ? Response.json(body) : new Response('<html>'))));
    expect(await fetchProduct('p-dark-choco')).toBeNull();
  });
  it('모르는 바코드는 서버 안내를 보여준다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ message: '안내' }, { status: 404 })));
    await expect(lookupBarcode('8800000000000')).rejects.toThrow('안내');
  });
  it('HTML 응답을 결과로 쓰지 않는다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>')));
    await expect(scanLabel({ imageBase64: 'A', mimeType: 'image/jpeg' }, DEFAULT_PROFILE)).rejects.toThrow();
  });
});

describe('서버의 최신 정보 반영', () => {
  const choco = PRODUCTS.find((p) => p.id === 'p-dark-choco')!;
  const serve = (handler: (url: string) => Promise<Response>) => vi.stubGlobal('fetch', vi.fn((url: string) => handler(url)));
  const deferred = () => {
    let resolve!: (r: Response) => void;
    const promise = new Promise<Response>((r) => { resolve = r; });
    return { promise, reply: (body: unknown) => act(async () => { resolve(Response.json(body)); await new Promise((r) => setTimeout(r, 20)); }) };
  };
  const milky = { ...choco, rawIngredients: '카카오매스, 카카오버터, 설탕, 전지분유', allergyStatement: '우유 함유' };
  beforeEach(() => store().updateProfile({ strictDairyFree: true }));

  it('서버에 우유가 추가되면 열린 결과를 차단으로 바꾼다', async () => {
    const d = deferred();
    serve(() => d.promise);
    mount();
    openSample(/다크초콜릿/);
    expect(screen.getByRole('dialog').textContent).toContain('최신 정보를 확인하고 있습니다');
    expect(screen.getByRole('dialog').textContent).not.toContain('유제품 차단');
    await d.reply({ product: milky, alternatives: [] });
    expect(screen.getByRole('dialog').textContent).toContain('유제품 성분이 확인되었습니다');
    expect(screen.getByRole('dialog').textContent).toContain('최신 정보로 바뀌었습니다');
  });
  it('내용이 같으면 바뀌었다고 하지 않는다', async () => {
    const d = deferred();
    serve(() => d.promise);
    mount();
    openSample(/다크초콜릿/);
    await d.reply({ product: choco, alternatives: [] });
    expect(screen.getByRole('dialog').textContent).not.toMatch(/바뀌었습니다|확인하고 있습니다|저장된 정보/);
  });
  it('서버에 닿지 않으면 저장된 정보라고 알린다', async () => {
    mount();
    openSample(/다크초콜릿/);
    expect(await screen.findByText(/저장된 정보로 표시합니다/)).toBeTruthy();
  });
  it('다른 상품을 연 뒤 온 응답은 화면을 바꾸지 않는다', async () => {
    const d = deferred();
    serve((url) => (url.includes('p-dark-choco') ? d.promise : Promise.reject(new TypeError('offline'))));
    mount();
    openSample(/다크초콜릿/);
    click('결과 닫기');
    openSample(/신라면 블랙/);
    await d.reply({ product: choco, alternatives: [] });
    expect(screen.getByRole('dialog', { name: /신라면 블랙/ })).toBeTruthy();
  });
  it('닫은 뒤에 차단 대상으로 바뀌면 알림으로 알린다', async () => {
    const d = deferred();
    serve(() => d.promise);
    mount();
    openSample(/다크초콜릿/);
    click('결과 닫기');
    await d.reply({ product: milky, alternatives: [] });
    expect(store().toast?.message).toContain('다크초콜릿 85%');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('차단 모드에서는 확인이 끝나기 전에 기록 버튼으로 먹어도 된다고 오해하지 않게 확인 중임을 남긴다', async () => {
    serve(() => new Promise(() => {}));
    mount();
    openSample(/다크초콜릿/);
    expect(screen.getByRole('status', { name: '정보 상태' }).textContent).toContain('최신 정보를 확인하고 있습니다');
  });
  it('서버 정보가 앱보다 오래됐으면 앱의 정보를 유지한다', async () => {
    const d = deferred();
    serve(() => d.promise);
    mount();
    openSample(/신라면 블랙/);
    await d.reply({ product: { ...PRODUCTS.find((p) => p.id === 'p-shin-black')!, rawIngredients: '소맥분', allergyStatement: '', updatedAt: '2020-01-01' }, alternatives: [] });
    expect(screen.getByRole('dialog').textContent).toContain('유제품 성분이 확인되었습니다');
  });
  it('서버의 대체품으로 바꾼다', async () => {
    const d = deferred();
    serve(() => d.promise);
    store().updateProfile({ strictDairyFree: false });
    mount();
    openSample(/바나나맛우유/);
    await d.reply({ product: PRODUCTS.find((p) => p.id === 'p-banana-milk'), alternatives: [{ ...choco, name: '서버 대체품' }] });
    expect(screen.getByText('서버 대체품')).toBeTruthy();
    expect(screen.queryByText('아몬드브리즈 언스위트')).toBeNull();
  });
});

describe('화면', () => {
  it('예시 상품을 확인하고 기록한다', () => {
    mount();
    openSample(/바나나맛우유/);
    expect(screen.getByRole('dialog').textContent).toContain('시너지 경고');
    click(/오늘 식단에 기록/);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(store().logs[0]).toMatchObject({ name: '바나나맛우유', totalScore: 72 });
    click('되돌리기');
    expect(store().logs).toEqual([]);
  });
  it('원재료를 누르면 설명이 열린다', () => {
    mount();
    openSample(/신라면 블랙/);
    click('팜유');
    expect(screen.getByText(/포화지방이 많은 기름/)).toBeTruthy();
  });
  it('대체품을 누르면 바로 그 결과를 보여준다', () => {
    mount();
    openSample(/바나나맛우유/);
    click(/아몬드브리즈/);
    expect(screen.getByRole('dialog', { name: /아몬드브리즈/ })).toBeTruthy();
  });
  it('차단 모드에서 유제품은 막고 다크초콜릿은 막지 않는다', () => {
    store().updateProfile({ strictDairyFree: true });
    mount();
    openSample(/신라면 블랙/);
    expect(screen.getByText('유제품 성분이 확인되었습니다')).toBeTruthy();
    click('결과 닫기');
    openSample(/다크초콜릿/);
    expect(screen.getByRole('dialog').textContent).not.toContain('유제품 차단');
  });
  it('배경과 ESC로 닫는다', () => {
    mount();
    openSample(/신라면 블랙/);
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(screen.queryByRole('dialog')).toBeNull();
    openSample(/신라면 블랙/);
    fireEvent.click(screen.getByRole('dialog'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('단축키로 검색해 메뉴로 이동한다', async () => {
    mount();
    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '뿌링클' } });
    fireEvent.click(await screen.findByRole('button', { name: /뿌링클/ }));
    expect(store().tab).toBe('dining');
    expect(screen.getByText(/시즈닝이 튀김 전체에/)).toBeTruthy();
  });
  it('외식 메뉴를 거르고 기록한다', () => {
    store().setTab('dining');
    mount();
    click('베이커리');
    fireEvent.click(screen.getByRole('checkbox'));
    expect(screen.getByText('메뉴 3개')).toBeTruthy();
    click(/소금빵/);
    click(/이 메뉴 먹었어요/);
    expect(store().logs[0]?.name).toBe('파리바게뜨 소금빵');
  });
  it('차단 모드에서 점수가 낮아도 우유 미확인 메뉴를 표시한다', () => {
    store().updateProfile({ strictDairyFree: true });
    store().setTab('dining');
    mount();
    expect(screen.getByRole('button', { name: /굽네치킨/ }).textContent).toContain('미확인');
    expect(screen.getByRole('button', { name: /굽네치킨/ }).textContent).not.toContain('클린');
    expect(screen.getByRole('button', { name: /돌체라떼/ }).textContent).toContain('유제품 차단');
  });
  it('체크인 전에는 진행 상태를, 미리보기에서는 예시 표시를 보여준다', () => {
    store().setTab('log');
    mount();
    expect(screen.getByText('체크인 3번을 더 하면 분석을 시작합니다.')).toBeTruthy();
    click('14일 예시 기록으로 리포트 미리보기');
    expect(screen.getByText('예시 데이터로 만든 화면입니다')).toBeTruthy();
    expect(store().logs).toEqual([]);
    expect(store().checkins).toEqual([]);
    click('예시 지우기');
    expect(screen.queryByText('예시 데이터로 만든 화면입니다')).toBeNull();
  });
  it('검색 결과에서도 우유 미확인 메뉴를 클린으로 표시하지 않는다', async () => {
    store().updateProfile({ strictDairyFree: true });
    mount();
    click('검색');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '굽네' } });
    const row = await screen.findByRole('button', { name: /굽네치킨/ });
    expect(row.textContent).toContain('미확인');
    expect(row.textContent).not.toContain('클린');
  });
  it('검색창은 브라우저의 ESC 지우기 동작을 쓰지 않는다', () => {
    mount();
    click('검색');
    expect(screen.getByRole('searchbox').getAttribute('type')).toBe('text');
  });
  it('차단 모드에서 통과한 상품도 포장지 확인을 안내한다', () => {
    store().updateProfile({ strictDairyFree: true });
    mount();
    openSample(/다크초콜릿/);
    expect(screen.getByText(/표기에서 유제품을 찾지 못했습니다/)).toBeTruthy();
  });
  it('같은 바코드는 화면에서 벗어나야 다시 인식한다', () => {
    const gate = createBarcodeGate();
    expect([gate.accept('a', 0), gate.accept('a', 1000), gate.accept('a', 2400)]).toEqual([true, false, false]);
    expect(gate.accept('a', 4000)).toBe(true);
    expect([gate.accept('b', 4500), gate.accept('b', 5600)]).toEqual([false, true]);
    gate.resume(20000);
    expect(gate.accept('b', 20500)).toBe(false);
  });
  it('촬영 화면에서 사진 전송을 알린다', () => {
    mount();
    expect(screen.getByText(/Google Gemini로 전송/)).toBeTruthy();
  });
  it('판독을 기다리는 동안 연 상품을 늦은 결과가 바꾸지 않는다', async () => {
    let reply!: (r: Response) => void;
    vi.stubGlobal('fetch', vi.fn((url: string) => url.includes('vision') ? new Promise<Response>((r) => { reply = r; }) : Promise.reject(new TypeError('offline'))));
    compress.mockResolvedValueOnce({ imageBase64: 'AAAA', mimeType: 'image/jpeg' });
    mount();
    fireEvent.change(screen.getByLabelText('사진 선택'), { target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] } });
    await waitFor(() => expect(reply).toBeTruthy());
    openSample(/바나나맛우유/);
    await act(async () => {
      reply(Response.json({ extracted: { ...toPayload(PRODUCTS[0]!), productName: '늦은 결과' }, alternatives: [] }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.getByRole('dialog', { name: /바나나맛우유/ })).toBeTruthy();
  });
  it('다른 화면이 열린 뒤 고른 사진은 판독하지 않는다', async () => {
    compress.mockClear();
    mount();
    const input = screen.getByLabelText('사진 선택');
    openSample(/바나나맛우유/);
    fireEvent.change(input, { target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] } });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(compress).not.toHaveBeenCalled();
  });
  it('늦게 온 첫 스트림이 두 번째 스트림을 끊지 않는다', async () => {
    const grants: ((s: MediaStream) => void)[] = [];
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: () => new Promise((r) => grants.push(r)) } });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    mount();
    click('예시 상품으로 바로 체험');
    click('예시 상품 닫기');
    await waitFor(() => expect(grants).toHaveLength(2));
    const second = { getTracks: () => [{ stop: vi.fn() }] } as unknown as MediaStream;
    await act(async () => { grants[1]!(second); await new Promise((r) => setTimeout(r, 10)); });
    await act(async () => { grants[0]!({ getTracks: () => [{ stop: vi.fn() }] } as unknown as MediaStream); await new Promise((r) => setTimeout(r, 10)); });
    expect((screen.getByLabelText('카메라 화면') as HTMLVideoElement).srcObject).toBe(second);
  });
  it('검색창이 열려 있으면 카메라를 끈다', async () => {
    const stop = vi.fn();
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: async () => ({ getTracks: () => [{ stop }] }) } });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    mount();
    await screen.findByLabelText('카메라 화면');
    click('검색');
    await waitFor(() => expect(stop).toHaveBeenCalled());
  });
  it('판정 근거가 없는 상품이 검색돼도 앱이 멈추지 않는다', async () => {
    const product = { ...PRODUCTS[0]!, id: 'x', name: '근거 없음', rawIngredients: '', allergyStatement: '', sugarG: null };
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ products: [product] })));
    expect(cleanOnly([product], DEFAULT_PROFILE)).toEqual([]);
    mount();
    click('검색');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '근거' } });
    expect((await screen.findByRole('button', { name: /근거 없음/ })).textContent).toContain('정보 부족');
  });
  it('기록 초기화는 확인을 거친다', () => {
    store().addLog({ name: 'a', axes: AXES, totalScore: 29 });
    store().setTab('profile');
    mount();
    click('모든 기록 지우기');
    expect(store().logs).toHaveLength(1);
    click('모두 지우기');
    expect(store().logs).toEqual([]);
  });
  it('카메라를 켠 뒤 탭을 옮기면 스트림을 끈다', async () => {
    const stop = vi.fn();
    const getUserMedia = vi.fn(async () => ({ getTracks: () => [{ stop }] }) as unknown as MediaStream);
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    mount();
    await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
    click('프로필');
    await waitFor(() => expect(stop).toHaveBeenCalled());
  });
  it('권한 창이 떠 있는 동안 떠나도 늦게 온 스트림을 끈다', async () => {
    const stop = vi.fn();
    let grant!: (s: MediaStream) => void;
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: () => new Promise((r) => { grant = r; }) } });
    mount();
    click('프로필');
    grant({ getTracks: () => [{ stop }] } as unknown as MediaStream);
    await waitFor(() => expect(stop).toHaveBeenCalled());
  });
});
