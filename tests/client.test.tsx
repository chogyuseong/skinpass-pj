// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, test, vi } from 'vitest';
import { App } from '../src/client/App.tsx';
import { ResultDrawer } from '../src/client/components/result/ResultDrawer.tsx';
import { createBarcodeGate } from '../src/client/components/scanner/barcodeGate.ts';
import { fetchMenus, fetchProduct, lookupBarcode, reconcile, searchProducts } from '../src/client/lib/api.ts';
import { dayLabel } from '../src/client/lib/format.ts';
import { fitWithin } from '../src/client/lib/imageCompress.ts';
import { buildPreview } from '../src/client/lib/previewData.ts';
import { guardSaved, restore, todayLoad, useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';
import { analyzeCorrelation } from '../src/shared/engine/correlationEngine.ts';
import { todayInKorea } from '../src/shared/engine/dairyVerdict.ts';
import { analyzeProduct, cleanOnly, toPayload } from '../src/shared/engine/productAnalysis.ts';
import { FRANCHISE_MENUS, PRODUCTS } from '../src/shared/data/seedData.ts';
import { SEARCH_ALIASES } from '../src/shared/data/searchAliases.ts';
import { initials, isDairyTrap, isInitials, isLatin, matchByAlias, matchMenusByInitials, matchProductsByInitials } from '../src/shared/engine/search.ts';
import { DEFAULT_PROFILE, type SkinStatus } from '../src/shared/types/domain.ts';

const scanned = vi.hoisted(() => ({ current: null as ((code: string) => void) | null }));
vi.mock('../src/client/components/scanner/useCamera.ts', async (original) => {
  const real = await original<typeof import('../src/client/components/scanner/useCamera.ts')>();
  return { useCamera: (paused: boolean, onBarcode: (code: string) => void) => { scanned.current = onBarcode; return real.useCamera(paused, onBarcode); } };
});
const store = () => useSkinPassStore.getState();
const AXES = { dairy: 29, sugar: 0, carb: 0, fat: 0 };
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
  localStorage.clear();
  store().resetAll();
  // 이 파일은 시작 안내를 마친 뒤의 화면을 다룬다. 시작 안내 자체는 tests/onboarding.test.tsx에서 확인한다.
  useSkinPassStore.setState({ onboarded: true, cameraStarted: true });
  store().setTab('scan');
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals(); Reflect.deleteProperty(navigator, 'mediaDevices'); });

const mount = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } })}><App /></QueryClientProvider>);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const openSample = (name: RegExp) => { click('예시 상품으로 바로 체험'); fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name })); };

// 굽네치킨 오리지널 줄(메뉴 이름 다음에 상호가 온다). 굽네치킨 메뉴가 여러 개라 상호만으로는 고를 수 없다.
const GOOBNE_ORIGINAL = /^오리지널\s*굽네치킨/;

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
    expect(restore(saved)).toEqual({ profile: DEFAULT_PROFILE, logs: [], checkins: [], recentProductIds: [], dairyBreak: null, dairyDays: [], avoids: { presets: [], words: [] } }));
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
  it('저장에 실패한 유제품 차단을 다른 탭이 끄지 못한다', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    store().updateProfile({ strictDairyFree: true, strictCrossContamination: true });
    spy.mockRestore();
    localStorage.setItem('skinpass', JSON.stringify({ state: { profile: DEFAULT_PROFILE, logs: [] }, version: 1 }));
    window.dispatchEvent(new StorageEvent('storage', { key: 'skinpass' }));
    expect(store().profile).toMatchObject({ strictDairyFree: true, strictCrossContamination: true });
  });
  test.each(['{}', 'null', '{"state":null}', '[]', '{"state":"x"}'])('다른 탭이 쓴 %s로 기록을 비우지 않는다', (raw) => {
    store().updateProfile({ strictDairyFree: true });
    store().addLog({ name: 'a', axes: AXES, totalScore: 29 });
    localStorage.setItem('skinpass', raw);
    window.dispatchEvent(new StorageEvent('storage', { key: 'skinpass' }));
    expect(store().profile.strictDairyFree).toBe(true);
    expect(store().logs).toHaveLength(1);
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
    await expect(lookupBarcode('8800000000001')).rejects.toThrow();
  });
});

describe('서버의 최신 정보 반영', () => {
  const choco = PRODUCTS.find((p) => p.id === 'p-dark-choco')!;
  // 스캔 탭은 열릴 때 음식 사진 모델이 있는지 묻는다(lib/photo.ts). 그 요청이 상품 응답을 함께 기다리면 한 응답의 본문을 둘이 나눠 읽게 되어 뺀다.
  const serve = (handler: (url: string) => Promise<Response>) => vi.stubGlobal('fetch', vi.fn((url: string) => (url === '/api/photo/status' ? Promise.reject(new TypeError('offline')) : handler(url))));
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
    expect(store().notice).toContain('다크초콜릿 85%');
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
    openSample(/바나나맛 가공유/);
    await d.reply({ product: PRODUCTS.find((p) => p.id === 'p-type-banana-milk'), alternatives: [{ ...choco, name: '서버 대체품' }] });
    expect(screen.getByText('서버 대체품')).toBeTruthy();
    expect(screen.queryByText('무가당 아몬드 음료')).toBeNull();
  });
});

// 2026-12-28: 사진 판독(한 업체 전용)을 지웠다. 음식 사진은 새 화면(components/photo/)으로 들어왔고,
// 서버에 모델이 없으면(이 시험의 fetch는 늘 실패) 준비 중 안내와 예시만 보인다. 사진을 고르거나 보내는 길과 그런 안내는 없어야 한다.
describe('사진 판독이 없는 상태', () => {
  it('사진을 고르거나 보내는 길과 그런 안내가 어디에도 없다', async () => {
    mount();
    await act(async () => { await new Promise((r) => setTimeout(r, 10)); });
    const nothingToSend = () => {
      for (const name of ['원재료명 촬영', '사진 올리기', '음식 사진 찍기', '앨범에서 고르기']) expect(screen.queryByRole('button', { name })).toBeNull();
      expect(document.querySelectorAll('input[type="file"][accept^="image"]')).toHaveLength(0);
      expect(document.body.textContent).not.toMatch(/촬영|사진[^.]*(보냅니다|보내 읽)/);
    };
    nothingToSend();
    click('음식 사진');
    expect(screen.getByText('음식 사진 읽기는 준비 중입니다')).toBeTruthy();
    nothingToSend();
    click('프로필');
    nothingToSend();
    click('검색');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '없는상품' } });
    nothingToSend();
  });
});

describe('등록되지 않은 바코드', () => {
  const answer = (requestStatus = 200) => vi.stubGlobal('fetch', vi.fn(async (url: string) =>
    url.endsWith('/api/requests') ? Response.json(requestStatus === 200 ? { ok: true } : { message: '등록 요청을 보내지 못했습니다.' }, { status: requestStatus }) : Response.json({ message: '등록되지 않은 상품입니다.' }, { status: 404 })));
  const scanUnknown = async () => {
    mount();
    await act(async () => { scanned.current!('8800000000001'); await new Promise((r) => setTimeout(r, 20)); });
    return screen.getByRole('dialog', { name: '등록되지 않은 상품' });
  };
  it('안전하다고 오해하지 않게 하고 다음 행동을 준다', async () => {
    answer();
    const dialog = await scanUnknown();
    expect(dialog.textContent).toContain('8800000000001');
    expect(dialog.textContent).toContain('알레르기 표시에서 우유를 확인');
    expect(dialog.textContent).not.toMatch(/클린|안전/);
    fireEvent.click(within(dialog).getByRole('button', { name: '이름으로 찾기' }));
    expect(screen.getByRole('searchbox')).toBeTruthy();
  });
  it('사용자가 누를 때만 바코드 숫자만 보낸다', async () => {
    answer();
    const dialog = await scanUnknown();
    const calls = () => vi.mocked(fetch).mock.calls.filter(([u]) => String(u).endsWith('/api/requests'));
    expect(calls()).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole('button', { name: '등록 요청하기' }));
    expect(await within(dialog).findByText(/^등록 요청을 보냈습니다/)).toBeTruthy();
    expect(calls()).toHaveLength(1);
    expect(JSON.parse(String(calls()[0]![1]!.body))).toEqual({ barcode: '8800000000001' });
  });
  it('요청이 실패하면 다시 누를 수 있다', async () => {
    answer(503);
    const dialog = await scanUnknown();
    fireEvent.click(within(dialog).getByRole('button', { name: '등록 요청하기' }));
    expect(await within(dialog).findByText('등록 요청을 보내지 못했습니다.')).toBeTruthy();
    expect((within(dialog).getByRole('button', { name: '등록 요청하기' }) as HTMLButtonElement).disabled).toBe(false);
  });
  it('연결이 끊긴 것을 미등록으로 말하지 않는다', async () => {
    mount();
    await act(async () => { scanned.current!('8800000000001'); await new Promise((r) => setTimeout(r, 20)); });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText(/연결 상태를 확인/)).toBeTruthy();
  });
});

describe('최신 정보 일관성', () => {
  const honey = PRODUCTS.find((p) => p.id === 'p-honey-butter')!;
  const oldClean = { ...honey, rawIngredients: '감자', allergyStatement: '', updatedAt: '2025-01-01' };
  const answer = (map: (url: string) => unknown) => vi.stubGlobal('fetch', vi.fn(async (url: string) => { const b = map(url); if (!b) throw new TypeError('offline'); return Response.json(b); }));
  it('검색 결과의 오래된 서버 정보보다 내장 정보를 쓴다', async () => {
    store().updateProfile({ strictDairyFree: true });
    answer((u) => (u.includes('search') ? { products: [oldClean] } : u.includes('/id/') ? { product: oldClean, alternatives: [] } : null));
    mount();
    click('검색');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '허니버터' } });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    const row = screen.getByRole('button', { name: /허니버터칩/ });
    expect(row.textContent).toContain('유제품 차단');
    fireEvent.click(row);
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(screen.getByRole('dialog').textContent).toContain('유제품 성분이 확인되었습니다');
  });
  it('대체품의 오래된 서버 정보를 믿지 않는다', async () => {
    store().updateProfile({ strictDairyFree: true });
    answer((u) => (u.includes('/id/') ? { product: PRODUCTS.find((p) => p.id === 'p-type-banana-milk'), alternatives: [oldClean] } : null));
    mount();
    openSample(/바나나맛 가공유/);
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(screen.queryByRole('button', { name: /허니버터칩/ })).toBeNull();
  });
  it('같은 날짜인데 내용이 다르면 유제품이 있는 쪽을 쓴다', () => {
    expect(reconcile({ ...oldClean, updatedAt: honey.updatedAt })).toEqual(honey);
    const milky = { ...PRODUCTS.find((p) => p.id === 'p-dark-choco')!, allergyStatement: '우유 함유' };
    expect(reconcile(milky)).toEqual(milky);
    const choco = PRODUCTS.find((p) => p.id === 'p-dark-choco')!;
    expect(reconcile({ ...choco, allergyStatement: '우유 함유', updatedAt: '2020-01-01' })).toEqual(choco);
    const newer = { ...oldClean, updatedAt: '2099-01-01' };
    expect(reconcile(newer)).toEqual(newer);
  });
  test.each(PRODUCTS.filter((p) => analyzeProduct(p, { ...DEFAULT_PROFILE, strictDairyFree: true }).grade === 'DAIRY_BLOCKED').map((p) => [p.name, p] as const))('같은 날짜면 %s의 유제품 정보를 지킨다', (_, p) => {
    const server = { ...p, rawIngredients: '소맥분, 팜유, 설탕, 변성전분', allergyStatement: '밀 함유', crossContaminationText: '' };
    expect(reconcile(server)).toEqual(p);
    expect(reconcile({ ...server, id: 'b-other' })).toEqual(p.barcode ? p : { ...server, id: 'b-other' });
  });
  it('같은 날짜에 판정 근거가 빠진 서버 정보를 쓰지 않는다', () => {
    const choco = PRODUCTS.find((p) => p.id === 'p-dark-choco')!;
    expect(reconcile({ ...choco, rawIngredients: '', allergyStatement: '' })).toEqual(choco);
  });
  it('같은 바코드의 다른 ID로 온 오래된 정보를 쓰지 않는다', () => {
    const maxim = PRODUCTS.find((p) => p.id === 'p-maxim-mocha')!;
    expect(reconcile({ ...maxim, id: 'b-8801037006391', rawIngredients: '커피', allergyStatement: '', updatedAt: '2025-01-01' })).toEqual(maxim);
  });
  test.each([['none'], ['unverified']])('서버 메뉴의 %s이 내장된 유제품 정보를 덮지 않는다', async (dairyStatus) => {
    const salt = FRANCHISE_MENUS.find((m) => m.id === 'm-pb-salt')!;
    answer(() => ({ menus: [{ ...salt, dairyStatus, dairyScore: 0, totalScore: 30 }] }));
    expect(await fetchMenus()).toEqual([salt]);
  });
  it('서버가 더 엄격하면 서버 메뉴를 쓴다', async () => {
    const m = { ...FRANCHISE_MENUS.find((x) => x.id === 'm-goobne-original')!, dairyStatus: 'contains' };
    answer(() => ({ menus: [m] }));
    expect(await fetchMenus()).toEqual([m]);
  });
  test.each([[{ menus: null }], [{ menus: [{ id: 'x' }] }], [{}], [{ menus: [] }]])('메뉴 응답 %j이면 내장 정보를 쓴다', async (body) => {
    answer(() => body);
    expect(await fetchMenus()).toEqual(FRANCHISE_MENUS);
  });
  it('날짜가 잘못된 행 하나 때문에 나머지 응답을 버리지 않는다', async () => {
    const soy = PRODUCTS.find((p) => p.id === 'p-maeil-soy')!;
    const bad = { ...honey, updatedAt: '2026-11-30T09:00:00' };
    answer((u) => (u.includes('search') ? { products: [bad, { ...soy, milkOnLabel: true, verifiedOn: '2026-11-30' }] } : { product: { ...soy, milkOnLabel: true, verifiedOn: '2026-11-30' }, alternatives: [bad, honey] }));
    expect((await searchProducts('매일')).products.map((p) => [p.id, p.milkOnLabel])).toEqual([['p-maeil-soy', true]]);
    const hit = await fetchProduct('p-maeil-soy');
    expect([hit?.product.milkOnLabel, hit?.alternatives.map((p) => p.id)]).toEqual([true, ['p-honey-butter']]);
  });
  it('검색 응답 형식이 다르면 내장 정보를 쓴다', async () => {
    answer((u) => (u.includes('search') ? { products: [{ id: 'x' }] } : null));
    expect((await searchProducts('허니버터')).products.map((p) => p.id)).toEqual(['p-honey-butter', 'p-type-honey-butter-almond']);
  });
  it('차단 알림은 열려 있는 창 안에 오래 보인다', async () => {
    store().updateProfile({ strictDairyFree: true });
    let resolve!: (r: Response) => void;
    vi.stubGlobal('fetch', vi.fn((u: string) => (u.includes('p-dark-choco') ? new Promise<Response>((r) => { resolve = r; }) : Promise.reject(new TypeError('offline')))));
    mount();
    openSample(/다크초콜릿/);
    click('결과 닫기');
    openSample(/신라면 블랙/);
    const choco = PRODUCTS.find((p) => p.id === 'p-dark-choco')!;
    await act(async () => { resolve(Response.json({ product: { ...choco, allergyStatement: '우유 함유' }, alternatives: [] })); await new Promise((r) => setTimeout(r, 20)); });
    expect(within(screen.getByRole('dialog')).getByText(/다크초콜릿 85%: 최신 정보에서/)).toBeTruthy();
    store().addLog({ name: 'x', axes: AXES, totalScore: 29 });
    expect(within(screen.getByRole('dialog')).getByText(/다크초콜릿 85%: 최신 정보에서/)).toBeTruthy();
  });
  it('의심 표기로 막힌 상품을 확인된 것처럼 말하지 않는다', async () => {
    store().updateProfile({ strictDairyFree: true });
    const p = { ...honey, id: 'x', name: '유자청', rawIngredients: '강원 유자, 설탕', allergyStatement: '' };
    answer((u) => (u.includes('search') ? { products: [p] } : null));
    mount();
    click('검색');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '유자청' } });
    fireEvent.click(await screen.findByRole('button', { name: /유자청/ }));
    expect(screen.getByText('유제품일 수 있는 표기가 있습니다')).toBeTruthy();
    expect(screen.queryByText('유제품 성분이 확인되었습니다')).toBeNull();
  });

  it('검색의 메뉴 점수도 서버 정보를 쓴다', async () => {
    const menu = { ...FRANCHISE_MENUS.find((m) => m.id === 'm-goobne-original')!, dairyStatus: 'contains', totalScore: 61 };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => { if (url.includes('franchises')) return Response.json({ menus: [menu] }); throw new TypeError('offline'); }));
    mount();
    click('검색');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '굽네' } });
    await waitFor(() => expect(screen.getByRole('button', { name: /굽네치킨/ }).textContent).toContain('유제품 있음'));
  });
  it('최신 정보가 오기 전에 기록했다면 기록의 점수도 고친다', async () => {
    let resolve!: (r: Response) => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((r) => { resolve = r; })));
    mount();
    openSample(/다크초콜릿/);
    click(/오늘 식단에 기록/);
    const before = store().logs[0]!;
    const choco = PRODUCTS.find((p) => p.id === 'p-dark-choco')!;
    await act(async () => { resolve(Response.json({ product: { ...choco, rawIngredients: '전지분유, 설탕', allergyStatement: '우유 함유' }, alternatives: [] })); await new Promise((r) => setTimeout(r, 20)); });
    expect(store().logs).toHaveLength(1);
    expect(store().logs[0]).toMatchObject({ id: before.id, consumedAt: before.consumedAt, axes: { dairy: 29 } });
    expect(store().logs[0]!.totalScore).toBeGreaterThan(before.totalScore);
  });
  it('되돌린 기록을 최신 정보가 되살리지 않는다', async () => {
    let resolve!: (r: Response) => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((r) => { resolve = r; })));
    mount();
    openSample(/다크초콜릿/);
    click(/오늘 식단에 기록/);
    click('되돌리기');
    const choco = PRODUCTS.find((p) => p.id === 'p-dark-choco')!;
    await act(async () => { resolve(Response.json({ product: { ...choco, rawIngredients: '전지분유' }, alternatives: [] })); await new Promise((r) => setTimeout(r, 20)); });
    expect(store().logs).toEqual([]);
  });
});

describe('검수 기반 판정 화면', () => {
  const soy = PRODUCTS.find((p) => p.id === 'p-maeil-soy')!;
  const verified = { ...soy, milkOnLabel: false, verifiedOn: todayInKorea(new Date(Date.now() - 86_400_000)) };
  const server = (product: object, reportStatus = 200) => vi.stubGlobal('fetch', vi.fn(async (u: string) => (u.endsWith('/api/reports')
    ? Response.json(reportStatus === 200 ? { ok: true } : { message: '신고를 보내지 못했습니다.' }, { status: reportStatus }) : Response.json({ product, alternatives: [] }))));
  const scanSoy = async () => {
    mount();
    await act(async () => { scanned.current!(soy.barcode!); await new Promise((r) => setTimeout(r, 30)); });
    return screen.getByRole('dialog');
  };
  beforeEach(() => store().updateProfile({ strictDairyFree: true }));
  it('바코드로 찾은 검수 상품만 우유 표시 없음과 확인 날짜를 보여준다', async () => {
    server(verified);
    const dialog = await scanSoy();
    expect(dialog.textContent).toContain('우유 표시 없음');
    expect(dialog.textContent).toContain('포장지를 확인');
    expect(dialog.textContent).toContain('당류, 흰쌀·밀가루, 기름·지방에서 많이 든 것을 찾지 못했습니다');
    expect(dialog.textContent).not.toContain('안전');
  });
  it('서버 확인이 끝나기 전과 실패한 뒤에는 확인되지 않음이다', async () => {
    let reply!: (r: Response) => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((r) => { reply = r; })));
    const dialog = await scanSoy();
    expect(dialog.textContent).toContain('확인되지 않음');
    expect(dialog.textContent).not.toMatch(/우유 표시 없음|클린/);
    await act(async () => { reply(Response.json({}, { status: 500 })); await new Promise((r) => setTimeout(r, 20)); });
    expect(dialog.textContent).toContain('확인되지 않음');
  });
  it('예시로 열면 검수 상품도 확인되지 않음이고 바코드를 안내한다', async () => {
    server(verified);
    mount();
    openSample(/매일두유/);
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(screen.getByRole('dialog').textContent).toContain('바코드를 비추면');
    expect(screen.getByRole('dialog').textContent).not.toContain('우유 표시 없음');
  });
  it('검수값이 우유 있음이면 엔진이 못 찾아도 차단한다', async () => {
    server({ ...verified, milkOnLabel: true });
    const dialog = await scanSoy();
    expect(dialog.textContent).toContain('유제품 차단');
    expect(dialog.textContent).toContain('포장지에서 우유 표시를 확인한 상품입니다');
  });
  it('목록에서 확인되지 않은 상품을 클린으로 보여주지 않는다', () => {
    mount();
    click('예시 상품으로 바로 체험');
    for (const b of within(screen.getByRole('dialog')).getAllByRole('button').slice(1)) expect(b.textContent).toMatch(/유제품 차단|확인되지 않음/);
  });
  it('신고하면 바로 확인되지 않음이 되고 바코드만 보낸다', async () => {
    server(verified);
    const dialog = await scanSoy();
    fireEvent.click(within(dialog).getByRole('button', { name: '포장지와 달라요' }));
    await waitFor(() => expect(dialog.textContent).toContain('확인되지 않음'));
    expect(dialog.textContent).not.toContain('우유 표시 없음');
    const [, init] = vi.mocked(fetch).mock.calls.find(([u]) => String(u).endsWith('/api/reports'))!;
    expect(JSON.parse(String(init!.body))).toEqual({ barcode: soy.barcode });
  });
  it('신고 전송이 실패해도 이 화면에서는 되돌리지 않는다', async () => {
    server(verified, 503);
    const dialog = await scanSoy();
    fireEvent.click(within(dialog).getByRole('button', { name: '포장지와 달라요' }));
    expect(await within(dialog).findByText('신고를 보내지 못했습니다.')).toBeTruthy();
    expect(dialog.textContent).not.toContain('우유 표시 없음');
  });
  it('닫은 뒤 검수값이 우유 있음으로 바뀌면 알린다', async () => {
    let reply!: (r: Response) => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((r) => { reply = r; })));
    await scanSoy();
    click('결과 닫기');
    await act(async () => { reply(Response.json({ product: { ...soy, milkOnLabel: true, verifiedOn: todayInKorea() }, alternatives: [] })); await new Promise((r) => setTimeout(r, 20)); });
    expect(store().notice).toContain('매일두유');
  });
  it('피부 관리 모드에는 판정 표시가 나오지 않는다', async () => {
    store().updateProfile({ strictDairyFree: false });
    server(verified);
    expect((await scanSoy()).textContent).not.toMatch(/우유 표시 없음|확인되지 않음/);
  });
  it('외식 메뉴는 없음으로 적혀 있어도 확인되지 않음이다', () => {
    store().setTab('dining');
    mount();
    for (const b of screen.getAllByRole('button', { name: /아메리카노/ })) expect(b.textContent).toContain('확인되지 않음');
  });
});

describe('화면', () => {
  it('예시 상품을 확인하고 기록한다', () => {
    mount();
    openSample(/바나나맛 가공유/);
    expect(screen.getByRole('dialog').textContent).toContain('유제품과 당이 함께 많습니다');
    click(/오늘 식단에 기록/);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(store().logs[0]).toMatchObject({ name: '바나나맛 가공유', totalScore: 72 });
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
    openSample(/바나나맛 가공유/);
    click(/무가당 아몬드 음료/);
    expect(screen.getByRole('dialog', { name: /무가당 아몬드 음료/ })).toBeTruthy();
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
    // 창 안쪽의 빈 곳을 누른 것은 닫지 않는다(테스트 환경에서 창의 크기는 0이라 (0, 0)이 창 안이다).
    fireEvent.click(screen.getByRole('dialog'), { clientX: 0, clientY: 0 });
    expect(screen.getByRole('dialog')).toBeTruthy();
    // 창 밖(배경)을 누르면 닫는다.
    // 창 안에서 누르기 시작해 밖에서 뗀 것(글자를 끌어 고르다 벗어난 경우)은 닫지 않는다.
    fireEvent.pointerDown(screen.getByRole('dialog'), { clientX: 0, clientY: 0 });
    fireEvent.click(screen.getByRole('dialog'), { clientX: 50, clientY: 50 });
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.pointerDown(screen.getByRole('dialog'), { clientX: 50, clientY: 50 });
    fireEvent.click(screen.getByRole('dialog'), { clientX: 50, clientY: 50 });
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
    expect(screen.getByText(new RegExp(`메뉴 ${FRANCHISE_MENUS.filter((m) => m.category === 'bakery' && isDairyTrap(m)).length}개`))).toBeTruthy();
    click(/소금빵/);
    click(/이 메뉴 먹었어요/);
    expect(store().logs[0]?.name).toBe('파리바게뜨 소금빵');
  });
  // 2026-12-28부터 목록은 등급 대신 많이 든 성분(lib/findings.ts)을 보인다. "많이 든 것 없음"이 우유가 없다는 말로 읽히지 않게, 우유를 모르는 메뉴는 그대로 확인되지 않음이다.
  it('일반 모드에서도 우유 미확인 메뉴를 많이 든 것 없음으로 보이지 않는다', () => {
    store().setTab('dining');
    mount();
    // 굽네 오리지널은 우유 여부를 모르고 점수가 0이다. 많이 든 것 없음이면 안전하다고 읽히므로 확인되지 않음으로 보인다.
    expect(screen.getByRole('button', { name: GOOBNE_ORIGINAL }).textContent).toContain('확인되지 않음');
    expect(screen.getByRole('button', { name: GOOBNE_ORIGINAL }).textContent).not.toContain('많이 든 것 없음');
    // 우유가 없다고 알려진 메뉴는 많이 든 것 없음이다.
    expect(screen.getAllByRole('button', { name: /아메리카노/ })[0]!.textContent).toContain('많이 든 것 없음');
    // 우유를 모르지만 다른 항목이 많으면 그 항목을 보인다(교촌 허니콤보: 흰쌀·밀가루 20/20).
    expect(screen.getByRole('button', { name: /허니콤보/ }).textContent).toContain('흰쌀·밀가루 많음');
    // 우유가 든 메뉴는 유제품 있음이다.
    expect(screen.getAllByRole('button', { name: /카페 라떼/ })[0]!.textContent).toContain('유제품 있음');
    expect(document.body.textContent).not.toMatch(/부담 (낮음|높음)/);
  });
  // 2026-12-28: 유제품이 든 메뉴는 펼치지 않아도 우유 없이 고르는 법이 보인다(lib/dairyFreeOrder.ts).
  it('유제품이 든 메뉴는 펼치지 않은 줄에 우유 없이 주문하거나 대신 고르는 법이 보인다', () => {
    store().setTab('dining');
    mount();
    const row = (name: RegExp, brand: string) => screen.getAllByRole('button', { name }).find((b) => b.textContent!.includes(brand))!.closest('li')!;
    const latte = row(/^카페 라떼/, '스타벅스');
    expect(latte.querySelector('[aria-expanded="true"]')).toBeNull();
    expect(within(latte).getByText('우유 없이 주문')).toBeTruthy();
    expect(latte.textContent).toContain('우유를 두유나 오트 음료로 바꿀 수 있는지 물어보세요.');
    // 배스킨라빈스에는 바꿀 만한 내장 메뉴가 없어 억지로 권하지 않는다(2027-01-01, QA-24. 전에는 매장에 없는 아메리카노였다).
    const alien = row(/^엄마는 외계인/, '배스킨라빈스');
    expect(alien.textContent).toContain('같은 매장에서 바꿀 메뉴를 찾지 못했습니다');
    expect(alien.textContent).not.toContain('아메리카노');
    const bigmac = row(/^빅맥/, '맥도날드');
    expect(within(bigmac).getByText('대신 고르기')).toBeTruthy();
    expect(bigmac.textContent).toContain(': 햄버거(우유 성분은 매장에 확인)');
    // 우유 여부를 모르는 메뉴와 우유가 없는 메뉴에는 보이지 않는다.
    for (const li of [screen.getByRole('button', { name: GOOBNE_ORIGINAL }).closest('li')!, row(/^아메리카노/, '스타벅스')]) {
      expect(within(li).queryByText('우유 없이 주문')).toBeNull();
      expect(within(li).queryByText('대신 고르기')).toBeNull();
    }
    expect(screen.getByText('점수는 어림잡은 값이고, 사진은 같은 종류의 음식입니다. 우유 성분은 매장에 확인하세요.')).toBeTruthy();
    // 펼친 설명의 "안전하게 주문하기"는 "주문할 때"로 바뀌었다.
    fireEvent.click(within(latte).getByRole('button', { name: /^카페 라떼/ }));
    expect(within(latte).getByText('주문할 때')).toBeTruthy();
    expect(document.body.textContent).not.toContain('안전하게 주문하기');
  });
  it('유제품 완전 차단 모드에서는 우유 없이 주문을 앞에 권하지 않고 대신 고를 메뉴만 보인다', () => {
    store().updateProfile({ strictDairyFree: true });
    store().setTab('dining');
    mount();
    expect(screen.queryAllByText('우유 없이 주문')).toEqual([]);
    const latte = screen.getAllByRole('button', { name: /^카페 라떼/ }).find((b) => b.textContent!.includes('스타벅스'))!.closest('li')!;
    expect(within(latte).getByText('대신 고르기')).toBeTruthy();
    expect(latte.textContent).toContain(': 아메리카노');
    // 펼친 설명의 "주문할 때"는 그대로 있다.
    fireEvent.click(within(latte).getByRole('button', { name: /^카페 라떼/ }));
    expect(within(latte).getByText('주문할 때')).toBeTruthy();
  });
  it('목록의 등급 표시에는 숫자를 보이지 않는다', () => {
    store().setTab('dining');
    mount();
    expect(screen.getByRole('button', { name: /돌체라떼/ }).textContent).not.toMatch(/\d/);
  });
  it('차단 모드에서 점수가 낮아도 우유 미확인 메뉴를 표시한다', () => {
    store().updateProfile({ strictDairyFree: true });
    store().setTab('dining');
    mount();
    expect(screen.getByRole('button', { name: GOOBNE_ORIGINAL }).textContent).toContain('확인되지 않음');
    expect(screen.getByRole('button', { name: GOOBNE_ORIGINAL }).textContent).not.toContain('클린');
    expect(screen.getByRole('button', { name: /돌체라떼/ }).textContent).toContain('유제품 차단');
  });
  it('체크인 전에는 진행 상태를, 미리보기에서는 예시 표시를 보여준다', () => {
    store().setTab('log');
    mount();
    expect(screen.getByText('체크인 14번을 더 하면 분석을 시작합니다.')).toBeTruthy();
    expect(screen.getByText('14번 중 0번')).toBeTruthy();
    const progress = screen.getByRole('progressbar', { name: '분석 준비' });
    expect(['aria-valuemin', 'aria-valuemax', 'aria-valuenow'].map((a) => progress.getAttribute(a))).toEqual(['0', '14', '0']);
    click('14일 예시 기록으로 리포트 미리보기');
    expect(screen.getByText('예시 데이터로 만든 화면입니다')).toBeTruthy();
    expect(screen.getByText(/유제품을 많이 먹은 날의 1~3일 뒤에 트러블이 더 잦았습니다/)).toBeTruthy();
    expect(screen.getByText(/수면, 스트레스, 생리 주기, 화장품처럼 기록하지 않은 이유일 수도 있습니다/)).toBeTruthy();
    expect(store().logs).toEqual([]);
    expect(store().checkins).toEqual([]);
    click('예시 지우기');
    expect(screen.queryByText('예시 데이터로 만든 화면입니다')).toBeNull();
  });
  it('뚜렷한 차이가 없으면 기록을 이어가면 된다고 알린다', () => {
    const day = (i: number, hour: number) => new Date(2026, 10, 1 + i, hour).toISOString();
    const axes = { dairy: 10, sugar: 10, carb: 10, fat: 10 };
    useSkinPassStore.setState({
      tab: 'log',
      logs: Array.from({ length: 16 }, (_, i) => ({ id: `l${i}`, name: '음식', consumedAt: day(i, 12), axes, totalScore: 40 })),
      checkins: Array.from({ length: 16 }, (_, i) => ({ id: `c${i}`, checkedAt: day(i, 8), status: i % 2 ? 'CLEAR' as const : 'INFLAMED_ACNE' as const })),
    });
    mount();
    expect(screen.getByText('아직 뚜렷한 트리거가 보이지 않습니다')).toBeTruthy();
    expect(screen.getByText(/식단 기록과 체크인을 이어가면/)).toBeTruthy();
    expect(screen.getByText(/원인을 확정하는 결과가 아닙니다/)).toBeTruthy();
    // 트러블 8번, 맑음 8번으로 날 수는 채웠다. 기록이 부족하다는 안내를 보이면 안 된다(QA-06).
    expect(screen.getByText(/우연으로도 생길 수 있는 정도/)).toBeTruthy();
    expect(screen.queryByText(/각각 4번은 있어야 합니다/)).toBeNull();
  });
  it('트러블이나 맑은 날이 모자라면 몇 번이 있어야 하는지 알린다(QA-06)', () => {
    const day = (i: number, hour: number) => new Date(2026, 10, 1 + i, hour).toISOString();
    const axes = { dairy: 10, sugar: 10, carb: 10, fat: 10 };
    useSkinPassStore.setState({
      tab: 'log',
      logs: Array.from({ length: 16 }, (_, i) => ({ id: `l${i}`, name: '음식', consumedAt: day(i, 12), axes, totalScore: 40 })),
      // 트러블 2번, 맑음 14번
      checkins: Array.from({ length: 16 }, (_, i) => ({ id: `c${i}`, checkedAt: day(i, 8), status: i % 8 ? 'CLEAR' as const : 'INFLAMED_ACNE' as const })),
    });
    mount();
    expect(screen.getByText('아직 뚜렷한 트리거가 보이지 않습니다')).toBeTruthy();
    expect(screen.getByText(/각각 4번은 있어야 합니다/)).toBeTruthy();
    expect(screen.queryByText(/우연으로도/)).toBeNull();
  });
  it('검색 결과에서도 우유 미확인 메뉴를 클린으로 표시하지 않는다', async () => {
    store().updateProfile({ strictDairyFree: true });
    mount();
    click('검색');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '굽네' } });
    const row = await screen.findByRole('button', { name: GOOBNE_ORIGINAL });
    expect(row.textContent).toContain('확인되지 않음');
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
    expect(screen.getByText('우유 여부가 확인되지 않았습니다')).toBeTruthy();
  });
  it('같은 바코드는 화면에서 벗어나야 다시 인식한다', () => {
    const gate = createBarcodeGate();
    expect([gate.accept('a', 0), gate.accept('a', 1000), gate.accept('a', 2400)]).toEqual([true, false, false]);
    expect(gate.accept('a', 4000)).toBe(true);
    expect([gate.accept('b', 4500), gate.accept('b', 5600)]).toEqual([false, true]);
    gate.resume(20000);
    expect(gate.accept('b', 20500)).toBe(false);
  });
  // 전에는 사진 판독으로 확인하던 run()의 규칙을 바코드로 확인한다(2026-12-28 사진 판독을 지움). 음식 사진 화면의 같은 규칙은 Task 4에서 확인한다.
  it('바코드를 찾는 동안 연 상품을 늦은 결과가 바꾸지 않는다', async () => {
    let reply!: (r: Response) => void;
    vi.stubGlobal('fetch', vi.fn((url: string) => url.includes('/barcode/') ? new Promise<Response>((r) => { reply = r; }) : Promise.reject(new TypeError('offline'))));
    mount();
    await act(async () => { scanned.current!('8800000000001'); await new Promise((r) => setTimeout(r, 10)); });
    expect(reply).toBeTruthy();
    openSample(/바나나맛 가공유/);
    await act(async () => {
      reply(Response.json({ product: { ...PRODUCTS[0]!, id: 'p-late', barcode: '8800000000001', name: '늦은 결과' }, alternatives: [] }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.getByRole('dialog', { name: /바나나맛 가공유/ })).toBeTruthy();
    expect(screen.queryByText('늦은 결과')).toBeNull();
  });
  it('다른 화면이 열린 뒤 읽힌 바코드는 찾지 않는다', async () => {
    const fetchMock = vi.fn(async (_url: string) => { throw new TypeError('offline'); });
    vi.stubGlobal('fetch', fetchMock);
    mount();
    openSample(/바나나맛 가공유/);
    fetchMock.mockClear();
    await act(async () => { scanned.current!('8800000000001'); await new Promise((r) => setTimeout(r, 20)); });
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('/barcode/'))).toEqual([]);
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
  // 원재료가 비면 채점 결과가 null이다. 이때도 사람이 확인한 우유 있음은 목록과 알림에 나와야 한다.
  test.each([[true, '유제품 차단'], [false, '정보 부족']])('원재료가 빈 우유 있음 상품은 차단 모드(%s)의 검색 목록에 %s로 나온다', async (strictDairyFree, label) => {
    store().updateProfile({ strictDairyFree });
    const product = { ...PRODUCTS[0]!, id: 'x', barcode: null, name: '근거 없음', rawIngredients: '', allergyStatement: '', sugarG: null, milkOnLabel: true };
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ products: [product] })));
    mount();
    click('검색');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '근거' } });
    expect((await screen.findByRole('button', { name: /근거 없음/ })).textContent).toContain(label);
  });
  test.each([true, false])('결과를 닫은 뒤 원재료가 빈 우유 있음 정보가 오면 차단 모드(%s)에서만 알린다', async (strictDairyFree) => {
    store().updateProfile({ strictDairyFree });
    const local = PRODUCTS.find((p) => p.id === 'p-maeil-soy')!;
    let answer!: (r: Response) => void;
    vi.stubGlobal('fetch', vi.fn((url: string) => new Promise<Response>((r) => { if (url.includes('/id/')) answer = r; })));
    mount();
    openSample(new RegExp(local.name));
    click('결과 닫기');
    const product = { ...local, rawIngredients: '', allergyStatement: '', sugarG: null, milkOnLabel: true, verifiedOn: '2026-11-30', updatedAt: '2099-01-01' };
    await act(async () => { answer(Response.json({ product, alternatives: [] })); await new Promise((r) => setTimeout(r, 10)); });
    expect(store().notice ?? '').toBe(strictDairyFree ? `${local.name}: 최신 정보에서 유제품이 확인되었습니다` : '');
  });
  it('다른 내장 상품의 행이 바코드를 가져가도 차단되는 내장 상품이 검색 목록에서 사라지지 않는다(독립 리뷰 16-5)', async () => {
    store().updateProfile({ strictDairyFree: true });
    const choco = PRODUCTS.find((p) => p.id === 'p-choco-emong')!;
    const crossed = { ...PRODUCTS.find((p) => p.id === 'p-type-almond-breeze')!, barcode: choco.barcode, name: '서버의 아몬드', updatedAt: '2099-01-01' };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => Response.json(url.includes('/search') ? { products: [crossed] } : {})));
    mount();
    click('검색');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'milk' } });
    // 서버의 답이 온 뒤를 봐야 하므로, 서버에만 있는 이름을 기다린다.
    expect(await screen.findByText('서버의 아몬드')).toBeTruthy();
    expect(screen.getByRole('button', { name: new RegExp(choco.name) }).textContent).toContain('유제품 차단');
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

// QA(2026-11-30)에서 찾은 문제의 회귀 테스트. 번호는 QA 보고서의 이슈 번호다.
describe('QA 수정', () => {
  const tick = (ms = 30) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
  it('QA-02 뒤로 가기는 앱을 벗어나지 않고 열린 창을 닫는다', async () => {
    mount();
    openSample(/바나나맛 가공유/);
    expect(screen.getByRole('dialog')).toBeTruthy();
    act(() => { window.dispatchEvent(new PopStateEvent('popstate')); });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('QA-02 버튼으로 닫은 직후 연 창은 늦게 온 뒤로 가기 신호에 닫히지 않는다', async () => {
    mount();
    openSample(/바나나맛 가공유/);
    click('결과 닫기');
    openSample(/허니버터칩/);
    await tick(60);
    expect(screen.getByRole('dialog').getAttribute('aria-label')).toContain('허니버터칩');
  });
  it('QA-02 닫은 창의 칸을 빼는 중에 연 창은 그 신호에 닫히지 않는다(독립 리뷰 9-1)', async () => {
    // 실제 브라우저에서는 history.go의 신호가 몇 ms 늦게 온다. 그 사이에 열린 창이 닫히던 문제다.
    const go = vi.spyOn(history, 'go').mockImplementation(() => undefined);
    mount();
    openSample(/바나나맛 가공유/);
    click('결과 닫기');
    await tick(20);
    expect(go).toHaveBeenCalled();
    const push = vi.spyOn(history, 'pushState');
    openSample(/허니버터칩/);
    // 이동이 끝나기 전에는 칸을 쌓지 않는다. 쌓으면 늦게 온 신호가 엉뚱한 칸에 내려앉는다.
    expect(push).not.toHaveBeenCalled();
    act(() => { window.dispatchEvent(new PopStateEvent('popstate', { state: null })); });
    expect(screen.getByRole('dialog').getAttribute('aria-label')).toContain('허니버터칩');
    // 그 뒤의 진짜 뒤로 가기는 창을 닫는다.
    act(() => { window.dispatchEvent(new PopStateEvent('popstate', { state: null })); });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('QA-04 서버 답을 기다리는 동안에는 없다고 하지 않는다(독립 리뷰 9-6)', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => undefined)));
    mount();
    click('검색');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '없는상품' } });
    await tick(20);
    expect(document.body.textContent).toContain('찾는 중');
    expect(document.body.textContent).not.toContain('찾는 상품이 없습니다');
  });
  it('입력한 바코드로 연 결과에는 그 바코드를 보여 준다(독립 리뷰 9-8)', async () => {
    mount();
    click('검색');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '8801056055202' } });
    click(/바코드 8801056055202/);
    await waitFor(() => expect(screen.getByRole('dialog').textContent).toContain('바코드 8801056055202'));
  });
  it('모든 기록 지우기는 따로 보관한 손상된 값도 지운다(독립 리뷰 9-7)', () => {
    localStorage.setItem('skinpass-damaged', '{broken');
    store().resetAll();
    expect(localStorage.getItem('skinpass-damaged')).toBeNull();
  });
  it('QA-03 검색에 바코드 숫자를 넣으면 그 바코드로 조회한다', async () => {
    mount();
    click('검색');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '8801056055202' } });
    click(/바코드 8801056055202/);
    await waitFor(() => expect(screen.getByRole('dialog').getAttribute('aria-label')).toContain('트레비'));
  });
  it('QA-03 검증 숫자가 틀린 바코드는 조회하지 않고 다시 확인하라고 알린다', () => {
    mount();
    click('검색');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '8801056055203' } });
    expect(screen.queryByRole('button', { name: /바코드 8801056055203/ })).toBeNull();
    expect(document.body.textContent).toContain('바코드 숫자를 다시 확인');
  });
  it('QA-04 서버에서 찾지 못했을 때는 없다고 하지 않고 확인하지 못했다고 알린다', async () => {
    mount();
    click('검색');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '없는상품' } });
    await waitFor(() => expect(document.body.textContent).toContain('서버에서 확인하지 못'));
    expect((await searchProducts('없는상품')).unchecked).toBe(true);
  });
  it('QA-04 서버가 정상으로 없다고 답하면 없다고 알린다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ products: [], menus: [] }), { status: 200, headers: { 'content-type': 'application/json' } })));
    mount();
    click('검색');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '없는상품' } });
    await waitFor(() => expect(document.body.textContent).toContain('찾는 상품이 없습니다'));
    expect(document.body.textContent).not.toContain('서버에서 확인하지 못');
  });
  it('QA-07 읽을 수 없는 저장 값은 따로 보관하고 빈 상태로 시작한다', () => {
    const kept: string[] = [];
    expect(guardSaved('{broken', (raw) => kept.push(raw))).toBeNull();
    expect(kept).toEqual(['{broken']);
    expect(guardSaved('{"state":{},"version":1}', (raw) => kept.push(raw))).toBe('{"state":{},"version":1}');
    expect(guardSaved(null, (raw) => kept.push(raw))).toBeNull();
    expect(kept).toHaveLength(1);
    // JSON이지만 모양이 다른 값도 말없이 덮어쓰지 않는다.
    expect(guardSaved('{"state":"x"}', (raw) => kept.push(raw))).toBeNull();
    expect(guardSaved('[1]', (raw) => kept.push(raw))).toBeNull();
    expect(kept).toHaveLength(3);
  });
  it('QA-11 검색 입력은 길이를 제한한다', () => {
    mount();
    click('검색');
    expect(screen.getByRole('searchbox').getAttribute('maxlength')).toBe('40');
  });
  it('QA-13 스캔과 카페·외식 화면에 구역 제목이 있다', () => {
    mount();
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThan(0);
    click('카페·외식');
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThan(0);
  });
});

describe('초성 검색(QA-12)', () => {
  it('글자의 첫소리만 뽑는다', () => {
    expect(initials('신라면 블랙')).toBe('ㅅㄹㅁㅂㄹ');
    expect(initials('Maxim 커피')).toBe('maximㅋㅍ');
  });
  it('초성 두 글자 이상만 초성 검색으로 본다', () => {
    expect([isInitials('ㅅㄹㅁ'), isInitials('ㅅ'), isInitials('신라'), isInitials('ㅅa'), isInitials('ㅏㅏ')]).toEqual([true, false, false, false, false]);
  });
  it('상품과 메뉴를 초성으로 찾는다', () => {
    expect(matchProductsByInitials(PRODUCTS, 'ㅅㄹㅁ').map((p) => p.id)).toEqual(['p-shin-black', 'p-shilla-white-bread']);
    expect(matchMenusByInitials(FRANCHISE_MENUS, 'ㅃㄹㅋ').map((m) => m.menuName)).toEqual(['뿌링클']);
    expect(matchProductsByInitials(PRODUCTS, 'ㅎㅎㅎㅎ')).toEqual([]);
  });
  it('키보드가 두 자음을 겹받침 낱자로 합쳐 보내도 찾는다(독립 리뷰 10-1)', () => {
    // 모음 없이 ㄹ, ㅁ을 이어 치면 'ㄻ' 한 글자로 들어오는 키보드가 있다.
    expect(isInitials('ㅅㄻ')).toBe(true);
    expect(matchProductsByInitials(PRODUCTS, 'ㅅㄻ').map((p) => p.id)).toEqual(['p-shin-black', 'p-shilla-white-bread']);
  });
  it('초성으로 찾지 못하면 기기에 저장된 상품만 찾는다고 알린다(독립 리뷰 10-6)', () => {
    mount();
    click('검색');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ㅎㅎㅎㅎ' } });
    expect(document.body.textContent).toContain('초성으로는');
  });
  it('검색 창에 초성을 넣으면 내장 상품을 바로 보여 주고, 서버의 최신 정보가 오면 그것으로 바꾼다', async () => {
    // 서버에 '우유 있음'이 있는데 목록이 내장 정보로 '확인되지 않음'을 보여 주던 문제(독립 리뷰 12-1).
    // 내장 정보만으로는 차단되지 않는 상품을 써야, 서버의 답이 반영됐는지 알 수 있다(독립 리뷰 13-2).
    store().updateProfile({ strictDairyFree: true });
    const breeze = PRODUCTS.find((p) => p.id === 'p-type-almond-breeze')!;
    const fetchMock = vi.fn(async (url: string) => new Response(JSON.stringify(String(url).includes('search') ? { products: [{ ...breeze, milkOnLabel: true, verifiedOn: todayInKorea(), updatedAt: todayInKorea() }] } : { menus: [] }), { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    mount();
    click('검색');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ㅁㄱㄷㅇㅁㄷ' } });
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: /무가당 아몬드 음료.*확인되지 않음/ })).toBeTruthy();
    await waitFor(() => expect(within(screen.getByRole('dialog')).getByRole('button', { name: /무가당 아몬드 음료.*유제품 차단/ })).toBeTruthy());
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('search?q='))).toBe(true);
    expect(within(screen.getByRole('dialog')).getAllByRole('button', { name: /무가당 아몬드 음료/ })).toHaveLength(1);
  });
  it('서버가 초성 검색에 없다고 답해도 내장 상품은 계속 보여 준다', async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response(JSON.stringify({ products: [], menus: [] }), { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    mount();
    click('검색');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ㅅㄹㅁ' } });
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes('search?q='))).toBe(true));
    await act(() => new Promise<void>((r) => setTimeout(r, 30)));
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: /신라면 블랙/ })).toBeTruthy();
  });
  it('이름 검색에서는 서버가 없다고 답하면 내장 상품을 덧붙이지 않는다', async () => {
    // 서버가 답했으면 서버가 기준이다. 내장 정보를 섞으면 서버에서 내려간 상품이 계속 보인다.
    const fetchMock = vi.fn(async (_url: string) => new Response(JSON.stringify({ products: [], menus: [] }), { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    mount();
    click('검색');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '신라면' } });
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: /신라면 블랙/ })).toBeTruthy();
    await waitFor(() => expect(within(screen.getByRole('dialog')).queryByRole('button', { name: /신라면 블랙/ })).toBeNull());
  });
  it('검색 창을 열면 중요한 알림이 떠 있어도 입력 칸에 포커스가 간다', () => {
    mount();
    act(() => { store().showToast('최신 정보에서 유제품이 확인되었습니다', undefined, true); });
    click('검색');
    expect(document.activeElement).toBe(screen.getByRole('searchbox'));
  });
});

describe('손상된 저장 값의 보관(QA-07, 실제 연결)', () => {
  it('앱을 시작할 때 읽을 수 없는 값을 따로 보관하고 알린다', async () => {
    vi.resetModules();
    localStorage.setItem('skinpass', '{broken');
    const fresh = await import('../src/client/store/useSkinPassStore.ts');
    await act(() => new Promise<void>((r) => setTimeout(r, 20)));
    expect(localStorage.getItem('skinpass-damaged')).toBe('{broken');
    expect(fresh.useSkinPassStore.getState().notice).toContain('읽지 못해');
    expect(fresh.useSkinPassStore.getState().logs).toEqual([]);
  });
});

describe('뒤로 가기 처리의 시작과 느린 이동(독립 리뷰 10-4, 10-10)', () => {
  it('창 칸 위에서 새로고침했거나 탭이 복원됐으면, 이동하지 않고 지금 칸의 숫자만 고친다', async () => {
    // 뒤에 칸이 없는 복원된 탭에서 이동을 시도하면 아무 일도 일어나지 않고 '이동 중'으로 남아, 이후에 연 창이 칸을 얻지 못했다(독립 리뷰 12-9).
    vi.resetModules();
    history.replaceState({ sheetDepth: 1 }, '');
    const go = vi.spyOn(history, 'go').mockImplementation(() => undefined);
    const { trackSheet } = await import('../src/client/lib/sheetHistory.ts');
    await act(() => new Promise<void>((r) => setTimeout(r, 20)));
    expect(go).not.toHaveBeenCalled();
    expect(history.state).toBeNull();
    // 그 뒤에 연 창은 칸을 얻는다.
    const push = vi.spyOn(history, 'pushState');
    trackSheet(() => undefined);
    expect(push).toHaveBeenCalledTimes(1);
    history.replaceState(null, '');
  });
  it('느린 이동 중 0.5초가 되기 전에 연 창도 늦은 신호에 닫히지 않는다(독립 리뷰 11-4)', async () => {
    vi.resetModules();
    history.replaceState(null, '');
    const { trackSheet } = await import('../src/client/lib/sheetHistory.ts');
    await new Promise<void>((r) => setTimeout(r, 10));
    vi.spyOn(history, 'go').mockImplementation(() => undefined);
    trackSheet(() => undefined)();
    await new Promise<void>((r) => setTimeout(r, 30));
    // 이동이 시작된 뒤, 0.5초 확인이 돌기 전에 창을 연다. 이때는 칸의 숫자와 열린 창의 수가 같아 보인다.
    let closed = false;
    trackSheet(() => { closed = true; });
    await new Promise<void>((r) => setTimeout(r, 560));
    window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
    expect(closed).toBe(false);
    history.replaceState(null, '');
  });
  it('이동이 0.5초 넘게 걸려도 끝난 것으로 치지 않아, 그 사이에 연 창이 늦은 신호에 닫히지 않는다', async () => {
    vi.resetModules();
    history.replaceState(null, '');
    const { trackSheet } = await import('../src/client/lib/sheetHistory.ts');
    await new Promise<void>((r) => setTimeout(r, 10));
    const go = vi.spyOn(history, 'go').mockImplementation(() => undefined);
    const untrack = trackSheet(() => undefined);
    untrack();
    await new Promise<void>((r) => setTimeout(r, 620));
    expect(go).toHaveBeenCalledTimes(1);
    // 끝나지 않은 이동 위에 또 이동을 얹지 않는다(얹으면 앱을 벗어난다).
    trackSheet(() => undefined)();
    await new Promise<void>((r) => setTimeout(r, 20));
    expect(go).toHaveBeenCalledTimes(1);
    // 그 사이에 연 창은 늦게 온 신호에 닫히지 않는다.
    let closed = false;
    trackSheet(() => { closed = true; });
    window.dispatchEvent(new PopStateEvent('popstate', { state: null }));
    expect(closed).toBe(false);
    history.replaceState(null, '');
  });
});

describe('영문 검색', () => {
  it('영문만으로 된 두 글자 이상의 검색어만 영문 검색으로 본다', () =>
    expect([isLatin('almond'), isLatin('Almond Milk'), isLatin('a'), isLatin('아몬드 a'), isLatin('12'), isLatin('  '), isLatin('아몬드 al'), isLatin('al 아몬드')]).toEqual([true, true, false, false, false, false, false, false]));
  it('별칭으로 상품과 메뉴를 찾는다. 띄어쓰기와 대소문자는 무시한다', () => {
    expect(matchByAlias(PRODUCTS, 'almond').map((p) => p.id).sort()).toEqual(['p-almond', 'p-hbaf-wasabi', 'p-type-almond-breeze', 'p-type-almond-choco', 'p-type-honey-butter-almond']);
    expect(matchByAlias(PRODUCTS, 'Banana  MILK').map((p) => p.id)).toEqual(['p-type-banana-milk']);
    expect(matchByAlias(FRANCHISE_MENUS, 'starbucks').length).toBe(FRANCHISE_MENUS.filter((m) => m.brandName === '스타벅스').length);
    expect(matchByAlias(PRODUCTS, 'zzzz')).toEqual([]);
    expect(matchByAlias(PRODUCTS, '아몬드')).toEqual([]);
  });
  it('별칭의 ID는 모두 실제 상품이나 메뉴이고, 모든 상품과 메뉴에 별칭이 있다', () => {
    const ids = [...PRODUCTS.map((p) => p.id), ...FRANCHISE_MENUS.map((m) => m.id)].sort();
    expect(Object.keys(SEARCH_ALIASES).sort()).toEqual(ids);
    // 검색어를 소문자로 바꿔 비교하므로 영문은 소문자로만 적는다. 한글은 음절만(낱자는 초성 검색이 맡는다).
    for (const words of Object.values(SEARCH_ALIASES)) for (const word of words) expect(word).toMatch(/^([a-z0-9 ]+|[가-힣0-9 ]+)$/);
  });
  it('한글 줄임말과 일상 이름으로도 찾는다(QA-04)', () => {
    const ids = (items: readonly { id: string }[]) => items.map((p) => p.id).sort();
    expect(ids(matchByAlias(PRODUCTS, '바나나우유'))).toEqual(['p-type-banana-milk']);
    expect(ids(matchByAlias(FRANCHISE_MENUS, '스벅'))).toEqual(ids(FRANCHISE_MENUS.filter((m) => m.brandName === '스타벅스')));
    expect(ids(matchByAlias(FRANCHISE_MENUS, '스벅'))).toContain('m-sb-dolce');
    expect(ids(matchByAlias(FRANCHISE_MENUS, '엽떡'))).toEqual(['m-yupdduk-jumeok', 'm-yupdduk-original', 'm-yupdduk-rose']);
    expect(ids(matchByAlias(FRANCHISE_MENUS, '뚜쥬'))).toEqual(['m-tlj-redbean']);
    expect(ids(matchByAlias(FRANCHISE_MENUS, '메가 커피'))).toEqual(ids(FRANCHISE_MENUS.filter((m) => m.brandName === '메가MGC커피')));
  });
  it('"우유"는 우유가 주재료인 음료만 찾고, 우유가 없는 음료는 섞지 않는다(QA-04)', () => {
    const found = matchByAlias(PRODUCTS, '우유');
    expect(found.map((p) => p.id).sort()).toEqual(['p-choco-emong', 'p-type-banana-milk', 'p-type-coffee-milk', 'p-type-strawberry-milk']);
    for (const p of found) expect(p.rawIngredients).toMatch(/^원유/);
    // 별칭은 부분 일치라서, 우유 없는 상품의 별칭에 "우유"가 들어가면 위 목록에 섞인다.
    for (const p of PRODUCTS.filter((x) => x.category === 'plant-milk')) expect((SEARCH_ALIASES[p.id] ?? []).join()).not.toContain('우유');
  });
  it('한 글자 한글은 별칭으로 찾지 않는다(QA-04)', () => {
    for (const q of ['우', '유', '스', '떡', '파']) {
      expect(matchByAlias(PRODUCTS, q)).toEqual([]);
      expect(matchByAlias(FRANCHISE_MENUS, q)).toEqual([]);
    }
  });
  it('검색 창에서 "우유", "스벅"을 넣으면 해당 상품과 메뉴가 나온다(QA-04)', () => {
    mount();
    click('검색');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '우유' } });
    const dialog = () => within(screen.getByRole('dialog'));
    expect(dialog().getByRole('button', { name: /바나나맛 가공유/ })).toBeTruthy();
    expect(dialog().queryByRole('button', { name: /아몬드 음료|두유/ })).toBeNull();
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '스벅' } });
    expect(dialog().getByRole('button', { name: /돌체라떼/ })).toBeTruthy();
  });
  it('카페·외식 화면에서도 한글 줄임말로 찾는다(QA-04)', () => {
    mount();
    click('카페·외식');
    fireEvent.change(screen.getByPlaceholderText('브랜드나 메뉴 이름'), { target: { value: '엽떡' } });
    expect(screen.getAllByRole('button', { name: /로제떡볶이/ })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /돌체라떼/ })).toBeNull();
  });
  it('검색 창에 영문을 넣으면 서버가 없다고 답한 뒤에도 내장 상품을 보여 준다', async () => {
    const fetchMock = vi.fn(async (_url: string) => new Response(JSON.stringify({ products: [], menus: [] }), { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    mount();
    click('검색');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'almond' } });
    // 서버의 답이 화면에 반영될 때까지 기다린다('찾는 중'이 아닌 상태). 답이 오기 전의 화면만 보고 통과하지 않게 한다.
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).includes('search?q=almond'))).toBe(true));
    await act(() => new Promise<void>((r) => setTimeout(r, 30)));
    expect(within(screen.getByRole('dialog')).getAllByRole('button', { name: /무가당 아몬드 음료/ })).toHaveLength(1);
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: /로스티드 아몬드/ })).toBeTruthy();
  });
  it('서버가 같은 상품의 최신 정보를 주면 그것 하나만, 서버의 판정으로 보여 준다', async () => {
    store().updateProfile({ strictDairyFree: true });
    const breeze = PRODUCTS.find((p) => p.id === 'p-type-almond-breeze')!;
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(String(url).includes('search') ? { products: [{ ...breeze, milkOnLabel: true, verifiedOn: todayInKorea(), updatedAt: todayInKorea() }] } : { menus: [] }), { status: 200, headers: { 'content-type': 'application/json' } })));
    mount();
    click('검색');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'almond' } });
    await waitFor(() => expect(within(screen.getByRole('dialog')).getByRole('button', { name: /무가당 아몬드 음료.*유제품 차단/ })).toBeTruthy());
    expect(within(screen.getByRole('dialog')).getAllByRole('button', { name: /무가당 아몬드 음료/ })).toHaveLength(1);
  });
  it('서버의 행이 다른 ID여도 바코드가 같으면 한 번만 보여 준다', async () => {
    const soy = PRODUCTS.find((p) => p.id === 'p-maeil-soy')!;
    vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(String(url).includes('search') ? { products: [{ ...soy, id: `b-${soy.barcode}`, name: 'Maeil Soy 99.9' }] } : { menus: [] }), { status: 200, headers: { 'content-type': 'application/json' } })));
    mount();
    click('검색');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'soy' } });
    await waitFor(() => expect(within(screen.getByRole('dialog')).getByRole('button', { name: /Maeil Soy/ })).toBeTruthy());
    expect(within(screen.getByRole('dialog')).queryByRole('button', { name: /매일두유 99\.9 플레인(?! 950ml)/ })).toBeNull();
  });
  it('검색 창에서 영문으로 메뉴도 찾는다', () => {
    mount();
    click('검색');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'bubble tea' } });
    expect(within(screen.getByRole('dialog')).getByRole('button', { name: /블랙밀크티/ })).toBeTruthy();
  });
  it('카페·외식 화면의 영문 검색은 분류와 함정 필터를 따르고, 같은 메뉴를 두 번 보여 주지 않는다', () => {
    mount();
    click('카페·외식');
    const box = screen.getByPlaceholderText('브랜드나 메뉴 이름');
    fireEvent.change(box, { target: { value: 'americano' } });
    // 별칭에 americano가 있고 이름에 아메리카노가 있는 메뉴가 한 번씩만 나온다.
    const americanos = FRANCHISE_MENUS.filter((m) => m.menuName.includes('아메리카노') && (SEARCH_ALIASES[m.id] ?? []).some((a) => a.includes('americano')));
    expect(americanos.length).toBeGreaterThan(2);
    expect(screen.getAllByRole('button', { name: /아메리카노/ })).toHaveLength(americanos.length);
    click('치킨');
    expect(screen.queryAllByRole('button', { name: /아메리카노/ })).toHaveLength(0);
    click('전체');
    fireEvent.change(box, { target: { value: 'bbq' } });
    expect(screen.getAllByRole('button', { name: /황금올리브치킨/ })).toHaveLength(1);
  });
});

describe('검색 창의 요청 줄이기와 이전 답 가리기(독립 리뷰 11-6)', () => {
  const serverOnly = { ...PRODUCTS[0]!, id: 'b-8801000000029', barcode: '8801000000029', name: '서버전용과자', brand: '시험', cleanAlternativeIds: [] };
  const answer = () => {
    const fetchMock = vi.fn(async (url: string) => new Response(JSON.stringify(
      String(url).includes('search') ? { products: decodeURIComponent(String(url)).endsWith('q=서버') ? [serverOnly] : [] } : { menus: [] },
    ), { status: 200, headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  };
  const wait = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
  it('빠르게 이어 친 글자는 한 번만 서버에 묻는다', async () => {
    const fetchMock = answer();
    mount();
    click('검색');
    for (const value of ['허', '허니', '허니버']) fireEvent.change(screen.getByRole('searchbox'), { target: { value } });
    await wait(450);
    expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('search'))).toHaveLength(1);
  });
  it('검색어를 바꾸면 이전 검색어의 답을 보여 주지 않는다', async () => {
    answer();
    mount();
    click('검색');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '서버' } });
    await waitFor(() => expect(within(screen.getByRole('dialog')).getByRole('button', { name: /서버전용과자/ })).toBeTruthy());
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '서버x' } });
    expect(within(screen.getByRole('dialog')).queryByRole('button', { name: /서버전용과자/ })).toBeNull();
    expect(document.body.textContent).toContain('찾는 중');
  });
});

describe('지우기 확인 창의 첫 포커스(독립 리뷰 11-7)', () => {
  it('되돌릴 수 없는 동작의 확인 창은 취소에 포커스를 둔다', () => {
    mount();
    click('프로필');
    click('모든 기록 지우기');
    expect(document.activeElement?.textContent).toBe('취소');
    expect(document.activeElement?.hasAttribute('data-autofocus')).toBe(true);
  });
});

describe('원재료가 비어 채점할 수 없는 상품의 결과 화면(독립 리뷰 15-9)', () => {
  const trevi = PRODUCTS.find((p) => p.id === 'p-trevi')!;
  const open = (milkOnLabel: boolean | null, strictDairyFree = true) => {
    const p = { ...trevi, rawIngredients: '', allergyStatement: '', crossContaminationText: '', sugarG: null, transFatG: null, carbsG: null, fiberG: null, milkOnLabel };
    useSkinPassStore.setState({ profile: { ...DEFAULT_PROFILE, strictDairyFree } });
    render(<ResultDrawer inspection={{ key: p.id, payload: toPayload(p), alternatives: [], sourceNote: null, freshness: null, product: p, byBarcode: true }} trigger={null} onClose={() => {}} onLogged={() => {}} onProduct={() => {}} />);
  };
  it('우유 있음으로 확인했으면 차단을 알린다', () => { open(true); expect(screen.getByText(/유제품 차단/)).toBeTruthy(); });
  it('확인한 것이 없거나 차단 모드가 아니면 다시 촬영하라고 안내한다', () => {
    open(null); expect(screen.queryByText(/유제품 차단/)).toBeNull(); cleanup();
    open(true, false);
    expect(screen.getByRole('dialog').textContent).toContain('다시 촬영');
  });
});
