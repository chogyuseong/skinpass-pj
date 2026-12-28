// @vitest-environment jsdom
// 음식 사진 화면(2026-12-28 음식 사진, 계획 Task 4): 갈래, 준비 전 예시, 동의, 보내기, 결과 창, 늦은 결과 버리기.
// 함께 볼 코드: src/client/components/photo/, src/client/lib/photo.ts
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/client/App.tsx';
import * as imageCompress from '../src/client/lib/imageCompress.ts';
import { scalePortion } from '../src/client/lib/portion.ts';
import { useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';
import { analyzeMealItem, defaultOn } from '../src/shared/photo/mealAnalysis.ts';
import type { MealItem, PhotoReading } from '../src/shared/photo/reading.ts';
import { DEFAULT_PROFILE } from '../src/shared/types/domain.ts';

vi.mock('../src/client/lib/imageCompress.ts', async (original) => ({ ...(await original<typeof imageCompress>()), compressImage: vi.fn() }));
const compress = vi.mocked(imageCompress.compressImage);
const store = () => useSkinPassStore.getState();

const none = { kcal: null, carbs: null, protein: null, fat: null, sugar: null };
const item = (name: string, ings: [string, 'certain' | 'likely' | 'possible'][], extra: Partial<MealItem> = {}): MealItem =>
  ({ name, confidence: 'high', portion: '1그릇', nutrition: none, ingredients: ings.map(([n, likelihood]) => ({ name: n, likelihood })), ...extra });
const pasta = item('크림 파스타', [['밀가루', 'certain'], ['크림', 'likely'], ['베이컨', 'certain']], { nutrition: { ...none, kcal: { min: 600, max: 800 }, carbs: { min: 70, max: 90 }, sugar: { min: 4, max: 8 } } });
const salad = item('샐러드', [['양상추', 'certain'], ['치즈', 'possible']], { nutrition: { ...none, kcal: { min: 100, max: 150 } } });
const latte = item('카페라떼', [['우유', 'certain'], ['에스프레소', 'certain']], { nutrition: { ...none, kcal: { min: 150, max: 200 } } });
const meal = (items: MealItem[], skipped = 0): PhotoReading => ({ kind: 'meal', items, skipped });

type Reply = { status?: number; body: unknown };
interface Server { status: Reply | Promise<Reply>; photo: (init: RequestInit) => Reply | Promise<Reply> }
let server: Server;
const fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
  const answer = async (r: Reply | Promise<Reply>) => { const { status = 200, body } = await r; return Response.json(body, { status }); };
  if (url === '/api/photo/status') return answer(server.status);
  if (url === '/api/photo' && init.method === 'POST') return answer(server.photo(init));
  throw new TypeError('offline');
});
const posts = () => fetchMock.mock.calls.filter(([url, init]) => url === '/api/photo' && init?.method === 'POST');
const READY = { body: { ready: true, vendor: '테스트 업체', minAge: null } };
const NOT_READY = { body: { ready: false } };
/** 늦게 오는 답. resolve를 부르기 전까지 기다린다. */
function later() {
  let resolve!: (r: Reply) => void;
  const promise = new Promise<Reply>((r) => { resolve = r; });
  return { promise, resolve };
}

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  URL.createObjectURL = vi.fn(() => 'blob:photo-1');
  URL.revokeObjectURL = vi.fn();
  server = { status: NOT_READY, photo: () => ({ body: { reading: meal([pasta]) } }) };
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
  compress.mockReset();
  compress.mockResolvedValue({ imageBase64: 'AAAA', mimeType: 'image/jpeg' });
  localStorage.clear();
  store().resetAll();
  useSkinPassStore.setState({ onboarded: true, tab: 'scan', photoConsent: { vendor: '테스트 업체', at: new Date().toISOString() } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const mount = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } })}><App /></QueryClientProvider>);
const file = () => new File(['x'], 'a.jpg', { type: 'image/jpeg' });
const modes = () => screen.getByRole('group', { name: '찾는 방법' });
const ready = async () => { server.status = READY; mount(); await screen.findByRole('button', { name: '음식 사진 찍기' }); };
/** 동의한 기기에서 사진을 고른다. */
const shoot = async () => { await act(async () => { fireEvent.change(screen.getByLabelText('찍은 사진 선택'), { target: { files: [file()] } }); await new Promise((r) => setTimeout(r, 0)); }); };
const result = () => screen.getByRole('dialog', { name: '음식 사진 결과' });
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 10)); });

describe('준비 전(모델이 없음)', () => {
  it('바코드가 처음 갈래이고, 사진 갈래는 준비 중과 예시만 보이며 파일 입력과 사진 보내기가 없다', async () => {
    const { container } = mount();
    await settle();
    expect(within(modes()).getByRole('button', { name: '바코드' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(modes()).getByRole('button', { name: '음식 사진' }));
    expect(screen.getByText('음식 사진 읽기는 준비 중입니다')).toBeTruthy();
    expect(screen.getByText(/어떻게 보이는지 예시를 먼저 볼 수 있습니다/)).toBeTruthy();
    expect(container.querySelectorAll('input[type="file"]')).toHaveLength(0);
    for (const name of ['바코드로 찾기', '이름으로 찾기', '직접 기록']) expect(screen.getByRole('button', { name })).toBeTruthy();
    expect(posts()).toEqual([]);
  });

  it('예시 결과에는 먹었어요가 없고 기록되지 않는다', async () => {
    mount();
    await settle();
    fireEvent.click(within(modes()).getByRole('button', { name: '음식 사진' }));
    for (const title of ['카페라떼와 크루아상', '김치찌개와 공기밥', '치킨텐더 샐러드']) {
      fireEvent.click(screen.getByRole('button', { name: new RegExp(title) }));
      const sheet = result();
      expect(within(sheet).getByText('예시 화면입니다. 숫자는 보여 드리려고 만든 값입니다.')).toBeTruthy();
      expect(within(sheet).queryByRole('button', { name: /먹었어요/ })).toBeNull();
      expect(within(sheet).getByText('예시는 기록되지 않습니다')).toBeTruthy();
      expect(sheet.querySelector('img')).toBeNull();
      fireEvent.click(within(sheet).getAllByRole('button', { name: '닫기' }).at(-1)!);
    }
    expect(store().logs).toEqual([]);
    expect(posts()).toEqual([]);
  });

  it('예시 셋의 유제품 판정은 seen, not_seen, maybe다', async () => {
    mount();
    await settle();
    fireEvent.click(within(modes()).getByRole('button', { name: '음식 사진' }));
    const box = () => within(result()).getByRole('region', { name: '피하는 것' });
    fireEvent.click(screen.getByRole('button', { name: /카페라떼와 크루아상/ }));
    expect(box().textContent).toContain('유제품이 들어 있는 것으로 보입니다');
    fireEvent.click(within(result()).getAllByRole('button', { name: '닫기' }).at(-1)!);
    fireEvent.click(screen.getByRole('button', { name: /김치찌개와 공기밥/ }));
    expect(box().textContent).toContain('유제품은 찾지 못했습니다');
    expect(box().textContent).toContain('없다는 뜻이 아닙니다');
    fireEvent.click(within(result()).getAllByRole('button', { name: '닫기' }).at(-1)!);
    fireEvent.click(screen.getByRole('button', { name: /치킨텐더 샐러드/ }));
    expect(box().textContent).toContain('유제품이 들어 있을 수도 있습니다');
  });
});

describe('준비됨', () => {
  it('사진이 처음 갈래다', async () => {
    await ready();
    expect(within(modes()).getByRole('button', { name: '음식 사진' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('사진은 테스트 업체로 보내 읽고, 스킨패스에는 저장하지 않습니다.')).toBeTruthy();
  });

  it('상태가 늦게 와도 사용자가 고른 갈래를 바꾸지 않는다. 고르지 않았으면 사진으로 바뀐다', async () => {
    const pending = later();
    server.status = pending.promise;
    mount();
    fireEvent.click(within(modes()).getByRole('button', { name: '바코드' }));
    await act(async () => { pending.resolve(READY); await new Promise((r) => setTimeout(r, 10)); });
    expect(within(modes()).getByRole('button', { name: '바코드' }).getAttribute('aria-pressed')).toBe('true');
    cleanup();
    const again = later();
    server.status = again.promise;
    mount();
    await act(async () => { again.resolve(READY); await new Promise((r) => setTimeout(r, 10)); });
    expect(within(modes()).getByRole('button', { name: '음식 사진' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('동의하기 전에는 보내지 않는다. 업체가 바뀌면 다시 묻고, 나이 확인 칸을 켜야 버튼이 된다', async () => {
    useSkinPassStore.setState({ photoConsent: { vendor: '옛 업체', at: new Date().toISOString() } });
    server.status = { body: { ready: true, vendor: '테스트 업체', minAge: 19 } };
    mount();
    fireEvent.click(await screen.findByRole('button', { name: '음식 사진 찍기' }));
    const sheet = screen.getByRole('dialog', { name: '사진을 보내기 전에' });
    expect(within(sheet).getByText('찍은 사진은 음식을 알아보기 위해 테스트 업체로 보냅니다. 스킨패스 서버에는 저장하지 않습니다.')).toBeTruthy();
    for (const line of ['사진에 든 위치 정보는 보내기 전에 지웁니다.', '얼굴이나 다른 사람이 나오지 않게 찍어 주세요.', '음식과 양은 AI가 어림한 것이라 틀릴 수 있습니다.']) expect(within(sheet).getByText(line)).toBeTruthy();
    const agree = within(sheet).getByRole('button', { name: '동의하고 사진 찍기' }) as HTMLButtonElement;
    expect(agree.disabled).toBe(true);
    fireEvent.click(within(sheet).getByRole('checkbox', { name: '만 19세 이상입니다' }));
    expect(agree.disabled).toBe(false);
    expect(posts()).toEqual([]);
    expect(store().photoConsent?.vendor).toBe('옛 업체');
    await act(async () => { fireEvent.change(within(sheet).getByLabelText('찍은 사진 선택'), { target: { files: [file()] } }); await new Promise((r) => setTimeout(r, 10)); });
    expect(store().photoConsent?.vendor).toBe('테스트 업체');
    expect(posts()).toHaveLength(1);
    expect(JSON.parse(String(posts()[0]![1]!.body))).toEqual({ imageBase64: 'AAAA', mimeType: 'image/jpeg' });
  });

  it('보내지 않기를 누르면 동의하지 않고 보내지 않는다. 앨범이면 버튼 글이 다르다', async () => {
    useSkinPassStore.setState({ photoConsent: null });
    await ready();
    fireEvent.click(screen.getByRole('button', { name: '앨범에서 고르기' }));
    const sheet = screen.getByRole('dialog', { name: '사진을 보내기 전에' });
    expect(within(sheet).getByRole('button', { name: '동의하고 사진 고르기' })).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: '보내지 않기' }));
    expect(screen.queryByRole('dialog', { name: '사진을 보내기 전에' })).toBeNull();
    expect(store().photoConsent).toBeNull();
    expect(posts()).toEqual([]);
  });

  it('음식 둘 중 하나를 빼고 양을 절반으로 바꿔 기록하면 기록 하나에 점수와 칼로리가 절반이다', async () => {
    server.photo = () => ({ body: { reading: meal([pasta, salad]) } });
    await ready();
    await shoot();
    const sheet = result();
    expect(within(sheet).getByRole('heading', { name: '음식 2개를 찾았습니다' })).toBeTruthy();
    expect(sheet.querySelector('img')?.getAttribute('src')).toBe('blob:photo-1');
    fireEvent.click(within(sheet).getByRole('checkbox', { name: '샐러드 넣기' }));
    const pastaRow = within(sheet).getByRole('group', { name: '크림 파스타' });
    fireEvent.click(within(pastaRow).getByRole('button', { name: '절반' }));
    const full = analyzeMealItem(pasta, new Set(defaultOn(pasta)));
    const half = scalePortion(full, 0.5);
    expect(within(sheet).getByText(/약 300~400kcal/)).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: `먹었어요 (+${half.totalScore}pt)` }));
    expect(store().logs).toHaveLength(1);
    expect(store().logs[0]).toMatchObject({ name: '크림 파스타 (사진)', portion: 0.5, totalScore: half.totalScore, axes: half.axes, kcal: { min: 300, max: 400 } });
    expect(screen.queryByRole('dialog', { name: '음식 사진 결과' })).toBeNull();
    // 사진은 저장하지 않고, 창을 닫으면 주소를 거둔다.
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:photo-1');
    expect(localStorage.getItem('skinpass')).not.toContain('blob:');
  });

  it('켠 음식이 없으면 먹었어요가 꺼진다', async () => {
    await ready();
    await shoot();
    fireEvent.click(within(result()).getByRole('checkbox', { name: '크림 파스타 넣기' }));
    expect((within(result()).getByRole('button', { name: /먹었어요/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('제목은 확신에 따라 다르고 로/으로를 받침으로 고른다', async () => {
    server.photo = () => ({ body: { reading: meal([latte]) } });
    await ready();
    await shoot();
    expect(within(result()).getByRole('heading', { name: '카페라떼로 보입니다' })).toBeTruthy();
    cleanup();
    server.photo = () => ({ body: { reading: meal([{ ...pasta, name: '김치찌개밥', confidence: 'medium' }]) } });
    await ready();
    await shoot();
    expect(within(result()).getByRole('heading', { name: '김치찌개밥 같습니다' })).toBeTruthy();
    cleanup();
    server.photo = () => ({ body: { reading: meal([{ ...pasta, name: '비빔밥', confidence: 'high' }]) } });
    await ready();
    await shoot();
    expect(within(result()).getByRole('heading', { name: '비빔밥으로 보입니다' })).toBeTruthy();
    cleanup();
    server.photo = () => ({ body: { reading: meal([{ ...pasta, name: '라면', confidence: 'low' }]) } });
    await ready();
    await shoot();
    expect(within(result()).getByRole('heading', { name: '라면일 수도 있습니다' })).toBeTruthy();
  });

  it('possible인 치즈를 누르면 유제품이 들어 있는 것으로 보인다', async () => {
    server.photo = () => ({ body: { reading: meal([salad]) } });
    await ready();
    await shoot();
    const box = () => within(result()).getByRole('region', { name: '피하는 것' });
    expect(box().textContent).toContain('유제품이 들어 있을 수도 있습니다');
    // 꺼진 채 시작하는 재료가 있으면 결과가 그 답에 달려 있어 처음부터 펼쳐 둔다(2026-12-28 검토).
    expect(within(result()).getByText('재료 보고 고치기').closest('details')!.open).toBe(true);
    expect(within(result()).getByText('들어 있을 수도 있습니다. 들어 있었으면 누르세요.')).toBeTruthy();
    const cheese = within(result()).getByRole('button', { name: '치즈' });
    expect(cheese.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(cheese);
    expect(box().textContent).toContain('유제품이 들어 있는 것으로 보입니다');
    expect(box().textContent).toContain('치즈');
  });

  it('유제품 완전 차단에서 유제품 재료를 끄면 확인되지 않음이고, 없다는 말과 초록이 없다', async () => {
    useSkinPassStore.setState({ profile: { ...DEFAULT_PROFILE, strictDairyFree: true } });
    server.photo = () => ({ body: { reading: meal([latte, item('물', [['물', 'certain']])]) } });
    await ready();
    await shoot();
    const box = () => within(result()).getByRole('region', { name: '피하는 것' });
    expect(box().textContent).toContain('유제품 차단');
    fireEvent.click(within(result()).getAllByText('재료 보고 고치기')[0]!);
    fireEvent.click(within(result()).getByRole('button', { name: '우유' }));
    expect(box().textContent).toContain('확인되지 않음');
    expect(box().textContent).toContain('사진으로는 우유가 들었는지 확인할 수 없습니다. 파는 곳에 묻거나 포장지를 확인하세요.');
    fireEvent.click(within(result()).getByRole('checkbox', { name: '카페라떼 넣기' }));
    expect(box().textContent).toContain('확인되지 않음');
    const text = result().textContent!;
    for (const word of ['우유 표시 없음', '유제품 없음', '유제품은 찾지 못했습니다']) expect(text).not.toContain(word);
    expect(result().innerHTML).not.toMatch(/text-clean|border-clean|fill-x/);
  });

  it('차단 모드에서 많이 든 것이 없으면 찾지 못했다고만 하고, 어림 기준 안내가 있다', async () => {
    useSkinPassStore.setState({ profile: { ...DEFAULT_PROFILE, strictDairyFree: true } });
    server.photo = () => ({ body: { reading: meal([item('샐러드', [['양상추', 'certain']])]) } });
    await ready();
    await shoot();
    expect(result().textContent).toContain('당류, 흰쌀·밀가루, 기름·지방이 많이 든 것은 찾지 못했습니다');
    expect(result().textContent).not.toContain('많지 않습니다');
    expect(within(result()).getByText('많고 적음은 이 앱이 정한 어림 기준이니 참고로만 보세요.')).toBeTruthy();
  });

  it('음식을 모두 빼면 넣은 음식이 없다고 하고, 찾지 못했다는 말과 칼로리를 그리지 않는다', async () => {
    useSkinPassStore.setState({ avoids: { presets: ['nuts'], words: [] } });
    await ready();
    await shoot();
    fireEvent.click(within(result()).getByRole('checkbox', { name: '크림 파스타 넣기' }));
    const box = within(result()).getByRole('region', { name: '피하는 것' });
    expect(box.textContent).toContain('넣은 음식이 없습니다');
    for (const word of ['찾지 못했습니다', '고른 것', '많습니다', '보통']) expect(box.textContent).not.toContain(word);
    expect(within(result()).queryByText(/kcal|칼로리를 알 수 없습니다/)).toBeNull();
    expect(within(result()).queryByRole('heading', { name: '칼로리와 영양' })).toBeNull();
  });

  it('음식을 모두 빼도 차단 모드는 확인되지 않음이다', async () => {
    useSkinPassStore.setState({ profile: { ...DEFAULT_PROFILE, strictDairyFree: true } });
    await ready();
    await shoot();
    fireEvent.click(within(result()).getByRole('checkbox', { name: '크림 파스타 넣기' }));
    const box = within(result()).getByRole('region', { name: '피하는 것' });
    expect(box.textContent).toContain('확인되지 않음');
    expect(box.textContent).not.toContain('넣은 음식이 없습니다');
  });

  it('먹은 양은 사진에서 본 양에 대한 배수로 고르고, 기록 목록에도 배로 적는다', async () => {
    await ready();
    await shoot();
    const row = within(result()).getByRole('group', { name: '크림 파스타' });
    expect(within(row).getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed')).map((b) => b.textContent)).toEqual(expect.arrayContaining(['절반', '전부', '1.5배', '2배']));
    expect(within(row).queryByRole('button', { name: '1개' })).toBeNull();
    fireEvent.click(within(row).getByRole('button', { name: '1.5배' }));
    fireEvent.click(within(result()).getByRole('button', { name: /먹었어요/ }));
    act(() => store().setTab('log'));
    expect(screen.getByText('크림 파스타 (사진) · 1.5배')).toBeTruthy();
  });

  it('읽지 못한 음식이 있으면 알린다', async () => {
    server.photo = () => ({ body: { reading: meal([pasta, salad], 1) } });
    await ready();
    await shoot();
    expect(within(result()).getByText('읽지 못한 음식이 1개 있습니다. 결과에 들어 있지 않습니다.')).toBeTruthy();
  });

  it('칼로리를 모르는 음식이 있으면 뺐다고 알린다', async () => {
    server.photo = () => ({ body: { reading: meal([pasta, item('김치', [['배추', 'certain']])]) } });
    await ready();
    await shoot();
    expect(within(result()).getByText(/약 600~800kcal/)).toBeTruthy();
    expect(within(result()).getByText('음식 1개는 칼로리를 알 수 없어 뺐습니다.')).toBeTruthy();
    expect(within(result()).getByText('사진으로 어림한 값입니다. 양과 조리법에 따라 크게 다를 수 있습니다.')).toBeTruthy();
  });

  it('피하는 것을 고르면 결과에 알린다. possible에만 있으면 있을 수도 있다고 한다', async () => {
    useSkinPassStore.setState({ avoids: { presets: ['nuts'], words: ['베이컨'] } });
    server.photo = () => ({ body: { reading: meal([pasta, item('쿠키', [['밀가루', 'certain'], ['아몬드', 'possible']])]) } });
    await ready();
    await shoot();
    const box = within(result()).getByRole('region', { name: '피하는 것' });
    // 사진 결과는 어림이라 유제품 문장과 같은 세기로 말한다. 바코드 결과 창은 "들어 있습니다" 그대로다(tests/avoidSettings.test.tsx).
    expect(box.textContent).toContain('피하는 것이 들어 있는 것으로 보입니다: 베이컨');
    expect(box.textContent).not.toContain('피하는 것이 들어 있습니다');
    expect(box.textContent).toContain('피하는 것이 들어 있을 수도 있습니다: 견과류·땅콩(아몬드)');
  });

  it('취소하면 요청을 끊고, 늦게 온 답이 창을 열지 않는다', async () => {
    const pending = later();
    server.photo = () => pending.promise;
    await ready();
    await shoot();
    expect(screen.getByText('사진을 읽고 있습니다')).toBeTruthy();
    const signal = posts()[0]![1]!.signal!;
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    expect(signal.aborted).toBe(true);
    await act(async () => { pending.resolve({ body: { reading: meal([pasta]) } }); await new Promise((r) => setTimeout(r, 10)); });
    expect(screen.queryByRole('dialog', { name: '음식 사진 결과' })).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:photo-1');
  });

  it('바코드 갈래로 바꾼 뒤 온 답도 버린다', async () => {
    const pending = later();
    server.photo = () => pending.promise;
    await ready();
    await shoot();
    fireEvent.click(within(modes()).getByRole('button', { name: '바코드' }));
    await act(async () => { pending.resolve({ body: { reading: meal([pasta]) } }); await new Promise((r) => setTimeout(r, 10)); });
    expect(screen.queryByRole('dialog', { name: '음식 사진 결과' })).toBeNull();
  });

  it('검색 창이 열린 뒤 온 답도 버린다', async () => {
    const pending = later();
    server.photo = () => pending.promise;
    await ready();
    await shoot();
    fireEvent.click(screen.getByRole('button', { name: '검색' }));
    await act(async () => { pending.resolve({ body: { reading: meal([pasta]) } }); await new Promise((r) => setTimeout(r, 10)); });
    expect(screen.queryByRole('dialog', { name: '음식 사진 결과' })).toBeNull();
  });

  it('탭을 떠난 뒤 온 답도 버린다', async () => {
    const pending = later();
    server.photo = () => pending.promise;
    await ready();
    await shoot();
    act(() => store().setTab('home'));
    await act(async () => { pending.resolve({ body: { reading: meal([pasta]) } }); await new Promise((r) => setTimeout(r, 10)); });
    expect(screen.queryByRole('dialog', { name: '음식 사진 결과' })).toBeNull();
  });

  it('포장지를 읽으면 바코드와 같은 결과 창을 연다', async () => {
    server.photo = () => ({ body: { reading: { kind: 'label', label: { isFoodLabel: true, productName: '초코 우유', rawIngredientsText: '원유, 설탕, 코코아', ingredients: ['원유', '설탕', '코코아'], allergyStatement: '우유 함유', crossContaminationText: '', nutrition: { sugarGrams: 20, transFatGrams: null, carbsGrams: null, fiberGrams: null } } } } });
    await ready();
    await shoot();
    const sheet = await screen.findByRole('dialog', { name: '초코 우유 분석 결과' });
    expect(within(sheet).getByText(/촬영한 사진에서 읽은 정보입니다/)).toBeTruthy();
  });

  it.each([
    ['음식이 아님', { kind: 'none', reason: 'not_food' }, '음식을 찾지 못했습니다. 음식이 크게 보이게 다시 찍어 주세요.'],
    ['흐림', { kind: 'none', reason: 'unclear' }, '사진이 흐리거나 어두워 알아보지 못했습니다. 다시 찍어 주세요.'],
  ])('%s이면 알리고 직접 기록을 둔다', async (_, reading, message) => {
    server.photo = () => ({ body: { reading } });
    await ready();
    await shoot();
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.getByRole('button', { name: '직접 기록' })).toBeTruthy();
  });

  it.each([
    [429, '오늘 읽을 수 있는 사진을 모두 썼습니다. 내일 다시 찍어 주세요.'],
    [504, '읽는 데 시간이 너무 오래 걸렸습니다. 다시 찍어 주세요.'],
  ])('%i이면 서버의 안내를 보인다', async (status, message) => {
    server.photo = () => ({ status, body: { message } });
    await ready();
    await shoot();
    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: '음식 사진 결과' })).toBeNull();
  });

  it('서버의 답이 형식에 맞지 않으면 결과를 열지 않는다', async () => {
    server.photo = () => ({ body: { reading: { kind: 'meal', items: [], skipped: 0 } } });
    await ready();
    await shoot();
    expect(screen.getByText('사진을 읽지 못했습니다. 잠시 후 다시 찍어 주세요.')).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: '음식 사진 결과' })).toBeNull();
  });

  it('사진을 줄이지 못하면 보내지 않는다', async () => {
    compress.mockRejectedValueOnce(new Error('too large'));
    await ready();
    await shoot();
    expect(screen.getByText('이 사진은 열 수 없습니다. 다른 사진을 골라 주세요.')).toBeTruthy();
    expect(posts()).toEqual([]);
  });

  it('검색에서 바코드 숫자를 고르면 바코드 갈래로 간다', async () => {
    await ready();
    fireEvent.click(screen.getByRole('button', { name: '검색' }));
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '8801037006391' } });
    fireEvent.click(screen.getByRole('button', { name: /바코드 8801037006391 조회/ }));
    await waitFor(() => expect(screen.getByRole('dialog', { name: /맥심 모카골드/ })).toBeTruthy());
    expect(within(modes()).getByRole('button', { name: '바코드' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('다시 찍기를 누르면 지난 사진 주소를 거둔다', async () => {
    await ready();
    await shoot();
    fireEvent.click(within(result()).getByRole('button', { name: '다시 찍기' }));
    expect(screen.queryByRole('dialog', { name: '음식 사진 결과' })).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:photo-1');
  });

  it('openScan으로 연 갈래를 따른다', async () => {
    server.status = READY;
    useSkinPassStore.setState({ tab: 'home' });
    mount();
    await settle();
    act(() => store().openScan('barcode'));
    await settle();
    expect(within(modes()).getByRole('button', { name: '바코드' }).getAttribute('aria-pressed')).toBe('true');
  });
});

describe('오늘 칼로리(피부 로그)', () => {
  it('사진으로 기록한 음식이 있을 때만 범위로 보인다', () => {
    useSkinPassStore.setState({ tab: 'log' });
    mount();
    expect(screen.queryByText(/사진으로 기록한 음식/)).toBeNull();
    cleanup();
    store().addLogs([
      { name: '크림 파스타 (사진)', axes: { dairy: 13, sugar: 0, carb: 20, fat: 0 }, totalScore: 33, kcal: { min: 600, max: 800 } },
      { name: '샐러드 (사진)', axes: { dairy: 0, sugar: 0, carb: 0, fat: 0 }, totalScore: 0, kcal: { min: 600, max: 812 } },
    ]);
    mount();
    expect(screen.getByText('사진으로 기록한 음식 2개 · 약 1,200~1,610kcal')).toBeTruthy();
  });
});
