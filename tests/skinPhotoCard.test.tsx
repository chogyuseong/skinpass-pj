// @vitest-environment jsdom
// 피부 사진 카드, 찍기 창, 비교 창, 모두 지우기(2026-12-28 음식 사진, 계획 Task 6).
// 함께 볼 코드: src/client/components/skinPhoto/, src/client/lib/skinPhotos.ts, src/client/components/scanner/useCamera.ts
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/client/App.tsx';
import { ProfileView } from '../src/client/components/profile/ProfileView.tsx';
import * as skin from '../src/client/lib/skinPhotos.ts';
import { useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';

const zxingLoaded = vi.hoisted(() => ({ count: 0 }));
vi.mock('@zxing/browser', () => { zxingLoaded.count++; return { BrowserMultiFormatOneDReader: class { decodeFromVideoElement() { return Promise.resolve({ stop() {} }); } } }; });
// 아직 끝나지 않은 피부 사진 읽기·쓰기. 기다릴 때 정해진 시간만 기다리면 느린 컴퓨터(GitHub 검사)에서 읽기가 끝나기 전에 확인해 실패한다(2026-12-28).
const pending = vi.hoisted(() => new Set<Promise<unknown>>());
vi.mock('../src/client/lib/skinPhotos.ts', async (original) => {
  const real = await original<typeof skin>();
  const track = <A extends unknown[], R>(run: (...args: A) => Promise<R>) => (...args: A) => {
    const work = run(...args);
    pending.add(work);
    const done = () => { pending.delete(work); };
    work.then(done, done);
    return work;
  };
  return { ...real, listSkinPhotos: track(real.listSkinPhotos), countSkinPhotos: track(real.countSkinPhotos), deleteSkinPhoto: track(real.deleteSkinPhoto), toSkinJpeg: vi.fn(async () => new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' })), saveSkinPhoto: vi.fn(track(real.saveSkinPhoto)), clearSkinPhotos: vi.fn(track(real.clearSkinPhotos)) };
});
const save = vi.mocked(skin.saveSkinPhoto);
const clear = vi.mocked(skin.clearSkinPhotos);

const store = () => useSkinPassStore.getState();
const photo = (day: string): skin.SkinPhoto => ({ day, takenAt: `${day}T08:00:00.000Z`, bytes: new Uint8Array([9]).buffer, type: 'image/jpeg' });
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

let stop: ReturnType<typeof vi.fn>;
let getUserMedia: ReturnType<typeof vi.fn>;
beforeEach(async () => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  URL.createObjectURL = vi.fn(() => `blob:${Math.random()}`);
  URL.revokeObjectURL = vi.fn();
  globalThis.indexedDB = new IDBFactory();
  const fetchMock = vi.fn(async () => { throw new TypeError('offline'); });
  vi.stubGlobal('fetch', fetchMock);
  stop = vi.fn();
  getUserMedia = vi.fn(async () => ({ getTracks: () => [{ stop }] }) as unknown as MediaStream);
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  pending.clear();
  save.mockClear();
  clear.mockClear();
  zxingLoaded.count = 0;
  localStorage.clear();
  store().resetAll();
  useSkinPassStore.setState({ onboarded: true, onboardedOn: '2026-12-01', tab: 'log' });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

/** 화면이 가라앉을 때까지: 20ms 뒤에도 끝나지 않은 사진 읽기·쓰기가 있으면 끝날 때까지 더 기다린다. */
const settle = () => act(async () => { do await new Promise((r) => setTimeout(r, 20)); while (pending.size > 0); });
const mount = async () => {
  const view = render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } })}><App /></QueryClientProvider>);
  await settle();
  return view;
};
const card = () => screen.getByRole('region', { name: '피부 사진' });
const capture = () => screen.getByRole('dialog', { name: '피부 사진 찍기' });
const openCapture = async () => {
  fireEvent.click(within(card()).getByRole('button', { name: '사진 찍기' }));
  await settle();
};

describe('카드', () => {
  it('사진이 없으면 쓰는 법을 알리고, 비교하기가 없다', async () => {
    await mount();
    expect(within(card()).getByText('일주일에 한 번 같은 각도로 찍어 두면 나란히 비교할 수 있습니다. 사진은 이 기기에만 저장됩니다.')).toBeTruthy();
    expect(within(card()).queryByRole('button', { name: '비교하기' })).toBeNull();
  });

  it('사진이 있으면 장 수와 마지막 날, 7일이 지났으면 며칠 전인지 알린다. 카드에는 사진을 그리지 않는다', async () => {
    await skin.saveSkinPhoto(photo(daysAgo(30)));
    await skin.saveSkinPhoto(photo(daysAgo(9)));
    await mount();
    expect(card().textContent).toContain('사진 2장');
    expect(within(card()).getByText('마지막 사진이 9일 전입니다')).toBeTruthy();
    expect(within(card()).getByRole('button', { name: '비교하기' })).toBeTruthy();
    expect(card().querySelector('img')).toBeNull();
  });

  it('한 장뿐이어도 보고 지울 수 있다', async () => {
    await skin.saveSkinPhoto(photo(daysAgo(2)));
    await mount();
    expect(within(card()).queryByRole('button', { name: '비교하기' })).toBeNull();
    fireEvent.click(within(card()).getByRole('button', { name: '사진 보기' }));
    const sheet = screen.getByRole('dialog', { name: '피부 사진' });
    expect(within(sheet).getAllByRole('img')).toHaveLength(1);
    fireEvent.click(within(sheet).getByRole('button', { name: '지우기' }));
    fireEvent.click(within(sheet).getByRole('button', { name: '지우기' }));
    await settle();
    expect(await skin.listSkinPhotos()).toEqual([]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('IndexedDB가 없어도 앱이 멈추지 않고 저장할 수 없다고 알린다', async () => {
    // @ts-expect-error 이 브라우저에 IndexedDB가 없는 경우
    globalThis.indexedDB = undefined;
    await mount();
    expect(within(card()).getByText('이 브라우저에서는 사진을 저장할 수 없습니다.')).toBeTruthy();
    expect(screen.getByRole('heading', { name: '오늘의 피부 부하' })).toBeTruthy();
  });
});

describe('찍기 창', () => {
  it('앞 카메라로 열고 바코드 라이브러리를 부르지 않는다', async () => {
    await mount();
    await openCapture();
    expect(getUserMedia).toHaveBeenCalledWith(expect.objectContaining({ video: expect.objectContaining({ facingMode: { ideal: 'user' } }) }));
    expect(zxingLoaded.count).toBe(0);
    expect(within(capture()).getByText(/얼굴만 타원 안에 들어오게/)).toBeTruthy();
    // 카메라가 켜졌을 때만 얼굴 타원을 그린다(QA-29).
    expect(capture().querySelector('[data-face-guide]')).toBeTruthy();
  });

  it('찍어서 저장하면 오늘 날짜로 저장되고 저장했다고 알린다', async () => {
    await mount();
    await openCapture();
    fireEvent.click(within(capture()).getByRole('button', { name: '찍기' }));
    await settle();
    expect(within(capture()).getByRole('img', { name: '찍은 피부 사진 미리 보기' }).className).not.toContain('scale-x');
    fireEvent.click(within(capture()).getByRole('button', { name: '저장' }));
    await settle();
    expect(screen.queryByRole('dialog', { name: '피부 사진 찍기' })).toBeNull();
    expect(store().toast?.message).toBe('피부 사진을 저장했습니다');
    expect((await skin.listSkinPhotos()).map((p) => p.day)).toEqual([today()]);
    expect(card().textContent).toContain('사진 1장');
  });

  it('다시 찍기를 누르면 카메라가 다시 켜질 때까지 찍기를 누를 수 없다', async () => {
    await mount();
    await openCapture();
    fireEvent.click(within(capture()).getByRole('button', { name: '찍기' }));
    await settle();
    getUserMedia.mockImplementation(() => new Promise(() => {}));
    fireEvent.click(within(capture()).getByRole('button', { name: '다시 찍기' }));
    await settle();
    expect((within(capture()).getByRole('button', { name: '찍기' }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(capture()).getByText('카메라를 켜고 있습니다')).toBeTruthy();
  });

  it('저장이 실패하면 저장했다고 하지 않고, 찍은 사진을 둔 채 다시 저장하거나 닫게 한다', async () => {
    save.mockRejectedValueOnce(new DOMException('full', 'QuotaExceededError'));
    await mount();
    await openCapture();
    fireEvent.click(within(capture()).getByRole('button', { name: '찍기' }));
    await settle();
    fireEvent.click(within(capture()).getByRole('button', { name: '저장' }));
    await settle();
    expect(within(capture()).getByRole('alert').textContent).toBe('사진을 저장하지 못했습니다. 기기의 저장 공간을 확인한 뒤 다시 저장해 주세요.');
    expect(within(capture()).getByRole('img', { name: '찍은 피부 사진 미리 보기' })).toBeTruthy();
    expect(within(capture()).getByRole('button', { name: '저장하지 않고 닫기' })).toBeTruthy();
    expect(store().toast?.message ?? '').not.toContain('저장했습니다');
    fireEvent.click(within(capture()).getByRole('button', { name: '다시 저장' }));
    await settle();
    expect(store().toast?.message).toBe('피부 사진을 저장했습니다');
  });

  it('52장이 찼으면 저장했다고 하지 않고 사진을 둔다', async () => {
    save.mockResolvedValueOnce('full');
    await mount();
    await openCapture();
    fireEvent.click(within(capture()).getByRole('button', { name: '찍기' }));
    await settle();
    fireEvent.click(within(capture()).getByRole('button', { name: '저장' }));
    await settle();
    expect(within(capture()).getByRole('alert').textContent).toContain('52장까지');
    expect(within(capture()).getByRole('img', { name: '찍은 피부 사진 미리 보기' })).toBeTruthy();
  });

  it('오늘 사진이 있으면 바꾼다고 알리고, 지난 사진을 거울처럼 뒤집어 30%로 겹친다', async () => {
    await skin.saveSkinPhoto(photo(daysAgo(7)));
    await skin.saveSkinPhoto(photo(today()));
    await mount();
    await openCapture();
    const video = within(capture()).getByLabelText('앞 카메라 화면');
    expect(video.className).toContain('-scale-x-100');
    const overlay = capture().querySelector('img[data-overlay]')!;
    expect(overlay.className).toContain('-scale-x-100');
    expect(overlay.className).toContain('opacity-30');
    const toggle = within(capture()).getByRole('switch', { name: '지난 사진 겹쳐 보기' }) as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    fireEvent.click(toggle);
    expect(capture().querySelector('img[data-overlay]')).toBeNull();
    fireEvent.click(within(capture()).getByRole('button', { name: '찍기' }));
    await settle();
    expect(within(capture()).getByText('오늘 찍은 사진을 바꿉니다')).toBeTruthy();
  });

  it('창을 닫으면 카메라가 꺼진다', async () => {
    await mount();
    await openCapture();
    expect(stop).not.toHaveBeenCalled();
    fireEvent.click(within(capture()).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(stop).toHaveBeenCalled());
  });

  it('탭을 옮기면 카메라가 꺼진다', async () => {
    await mount();
    await openCapture();
    act(() => store().setTab('home'));
    await waitFor(() => expect(stop).toHaveBeenCalled());
  });

  it('화면이 숨으면 카메라가 꺼진다', async () => {
    await mount();
    await openCapture();
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await waitFor(() => expect(stop).toHaveBeenCalled());
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  });

  it('카메라를 켜는 중에 닫아도 늦게 온 영상을 끈다', async () => {
    let grant!: (s: MediaStream) => void;
    getUserMedia.mockImplementation(() => new Promise((r) => { grant = r; }));
    await mount();
    await openCapture();
    fireEvent.click(within(capture()).getByRole('button', { name: '닫기' }));
    await act(async () => { grant({ getTracks: () => [{ stop }] } as unknown as MediaStream); await new Promise((r) => setTimeout(r, 10)); });
    expect(stop).toHaveBeenCalled();
  });

  it('카메라를 쓸 수 없으면 사진을 골라 찍을 수 있다', async () => {
    getUserMedia.mockRejectedValue(new DOMException('no', 'NotAllowedError'));
    await mount();
    await openCapture();
    expect(within(capture()).getByText('카메라 권한이 꺼져 있습니다')).toBeTruthy();
    const input = within(capture()).getByLabelText('피부 사진 선택');
    expect(input.getAttribute('capture')).toBe('user');
    // QA-29(2027-01-01): 카메라가 꺼져 있으면 얼굴 타원을 그리지 않는다(안내 글을 가로질렀다). 어두운 바탕 위 "사진 고르기"는 밝은 단추다.
    expect(capture().querySelector('[data-face-guide]')).toBeNull();
    expect(within(capture()).queryByText(/타원/)).toBeNull();
    const pick = within(capture()).getByRole('button', { name: '사진 고르기' });
    expect(pick.className).toContain('btn-secondary');
    expect(pick.className).not.toContain('btn-primary');
    await act(async () => { fireEvent.change(input, { target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] } }); await new Promise((r) => setTimeout(r, 10)); });
    expect(within(capture()).getByRole('img', { name: '찍은 피부 사진 미리 보기' })).toBeTruthy();
  });

  it('사진이나 날짜를 밖으로 보내지 않는다', async () => {
    await mount();
    await openCapture();
    fireEvent.click(within(capture()).getByRole('button', { name: '찍기' }));
    await settle();
    fireEvent.click(within(capture()).getByRole('button', { name: '저장' }));
    await settle();
    const sent = vi.mocked(fetch).mock.calls.map(([url, init]) => `${String(url)} ${String((init as RequestInit | undefined)?.body ?? '')}`).join('\n');
    expect(sent).not.toContain(today());
    expect(sent).not.toMatch(/image|blob|skin/);
  });
});

describe('비교 창', () => {
  it('첫 사진과 마지막 사진을 나란히 보이고, 점수나 판정이 없다. 지우기는 한 번 더 묻는다', async () => {
    for (const n of [21, 14, 7]) await skin.saveSkinPhoto(photo(daysAgo(n)));
    await mount();
    fireEvent.click(within(card()).getByRole('button', { name: '비교하기' }));
    const sheet = screen.getByRole('dialog', { name: '피부 사진 비교' });
    expect(within(sheet).getByText('빛과 각도에 따라 달라 보일 수 있습니다.')).toBeTruthy();
    const [left, right] = within(sheet).getAllByRole('combobox') as HTMLSelectElement[];
    expect(left!.value).toBe(daysAgo(21));
    expect(right!.value).toBe(daysAgo(7));
    expect(within(sheet).getAllByRole('img')).toHaveLength(2);
    expect(within(sheet).getAllByRole('link', { name: '이 사진 저장' })[0]!.getAttribute('download')).toBe(`skinpass-skin-${daysAgo(21)}.jpg`);
    expect(sheet.textContent).not.toMatch(/점|좋아|나빠|개선|악화|→|↑|↓/);
    fireEvent.click(within(sheet).getAllByRole('button', { name: '지우기' })[0]!);
    expect(within(sheet).getByText('이 사진을 지울까요?')).toBeTruthy();
    expect((await skin.listSkinPhotos())).toHaveLength(3);
    fireEvent.click(within(sheet).getAllByRole('button', { name: '지우기' })[0]!);
    await settle();
    expect((await skin.listSkinPhotos()).map((p) => p.day)).toEqual([daysAgo(14), daysAgo(7)]);
  });
});

describe('모두 지우기', () => {
  it('피부 사진도 지우고, 다 지운 뒤에 지웠다고 알린다. 사진이 있으면 내보내기 파일에 없다고 알린다', async () => {
    await skin.saveSkinPhoto(photo(daysAgo(3)));
    render(<ProfileView />);
    await settle();
    expect(screen.getByText('피부 사진은 내보내기 파일에 들어가지 않습니다.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '모든 기록 지우기' }));
    expect(within(screen.getByRole('dialog')).getByText(/피부 사진/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '모두 지우기' }));
    await settle();
    expect(await skin.listSkinPhotos()).toEqual([]);
    expect(store().toast?.message).toBe('모든 기록을 지웠습니다');
    expect(screen.queryByText('피부 사진은 내보내기 파일에 들어가지 않습니다.')).toBeNull();
  });

  it('지우지 못하면 사이트 데이터를 지우라고 알린다', async () => {
    clear.mockRejectedValueOnce(new skin.SkinPhotoError('failed'));
    render(<ProfileView />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: '모든 기록 지우기' }));
    fireEvent.click(screen.getByRole('button', { name: '모두 지우기' }));
    await settle();
    expect(store().notice).toBe('피부 사진을 지우지 못했습니다. 브라우저의 사이트 데이터를 지워 주세요.');
    expect(store().toast?.message ?? '').not.toBe('모든 기록을 지웠습니다');
  });

  it('개인정보 안내에 피부 사진을 적는다', async () => {
    render(<ProfileView />);
    fireEvent.click(screen.getByRole('button', { name: '개인정보 안내' }));
    const article = within(screen.getByRole('dialog')).getByRole('article');
    for (const title of ['이 기기에만 저장하는 것', '카메라', '기록 지우기']) {
      const section = within(article).getByRole('heading', { name: title }).parentElement!;
      expect(section.textContent, title).toContain('피부 사진');
    }
  });
});
