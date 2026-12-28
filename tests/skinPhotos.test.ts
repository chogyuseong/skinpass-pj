// 피부 사진 저장소(2026-12-28 음식 사진, 계획 Task 6). 사진은 이 기기의 IndexedDB에만 있다.
// 함께 볼 코드: src/client/lib/skinPhotos.ts
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_SKIN_PHOTOS, SkinPhotoError, clearSkinPhotos, countSkinPhotos, deleteSkinPhoto, listSkinPhotos, saveSkinPhoto, type SkinPhoto } from '../src/client/lib/skinPhotos.ts';

const photo = (day: string, byte = 1): SkinPhoto => ({ day, takenAt: `${day}T08:00:00.000Z`, bytes: new Uint8Array([byte]).buffer, type: 'image/jpeg' });
const dayOf = (n: number) => new Date(Date.UTC(2026, 0, 1 + n)).toISOString().slice(0, 10);

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

describe('피부 사진 저장소', () => {
  it('저장하고 날짜순으로 돌려준다. 같은 날은 바꾼다', async () => {
    expect(await saveSkinPhoto(photo('2026-12-20'))).toBe('saved');
    expect(await saveSkinPhoto(photo('2026-12-06'))).toBe('saved');
    expect(await saveSkinPhoto(photo('2026-12-20', 9))).toBe('saved');
    const list = await listSkinPhotos();
    expect(list.map((p) => p.day)).toEqual(['2026-12-06', '2026-12-20']);
    expect(new Uint8Array(list[1]!.bytes)[0]).toBe(9);
    expect(await countSkinPhotos()).toBe(2);
  });

  it(`${MAX_SKIN_PHOTOS}장이면 새 날은 full이고 같은 날은 바꿀 수 있다`, async () => {
    expect(MAX_SKIN_PHOTOS).toBe(52);
    for (let i = 0; i < MAX_SKIN_PHOTOS; i++) expect(await saveSkinPhoto(photo(dayOf(i)))).toBe('saved');
    expect(await saveSkinPhoto(photo(dayOf(100)))).toBe('full');
    expect(await saveSkinPhoto(photo(dayOf(3), 7))).toBe('saved');
    expect(await countSkinPhotos()).toBe(MAX_SKIN_PHOTOS);
  });

  it('한 장 지우기와 모두 지우기', async () => {
    await saveSkinPhoto(photo('2026-12-06'));
    await saveSkinPhoto(photo('2026-12-13'));
    await deleteSkinPhoto('2026-12-06');
    expect((await listSkinPhotos()).map((p) => p.day)).toEqual(['2026-12-13']);
    await clearSkinPhotos();
    expect(await listSkinPhotos()).toEqual([]);
  });

  it('처음 저장할 때 오래 남겨 달라고 한 번 묻는다(거절해도 저장한다)', async () => {
    const persist = vi.fn(async () => false);
    Object.defineProperty(navigator, 'storage', { configurable: true, value: { persist } });
    expect(await saveSkinPhoto(photo('2026-12-06'))).toBe('saved');
    await saveSkinPhoto(photo('2026-12-13'));
    expect(persist).toHaveBeenCalledTimes(1);
    Object.defineProperty(navigator, 'storage', { configurable: true, value: undefined });
  });

  it('IndexedDB가 없으면 unavailable 오류를 낸다', async () => {
    // @ts-expect-error 이 브라우저에 IndexedDB가 없는 경우
    globalThis.indexedDB = undefined;
    await expect(listSkinPhotos()).rejects.toBeInstanceOf(SkinPhotoError);
    await expect(listSkinPhotos()).rejects.toMatchObject({ kind: 'unavailable' });
    // 모두 지우기는 지울 것이 없으므로 그대로 끝난다.
    await expect(clearSkinPhotos()).resolves.toBeUndefined();
  });

  // 열지 못한 것은 사진이 없다는 뜻이 아니다. 얼굴 사진이 남았는데 지웠다고 하면 안 된다.
  it('IndexedDB는 있는데 열지 못하면 모두 지우기가 실패로 끝난다', async () => {
    vi.spyOn(indexedDB, 'open').mockImplementation(() => { throw new DOMException('lost', 'UnknownError'); });
    await expect(clearSkinPhotos()).rejects.toBeInstanceOf(SkinPhotoError);
  });
});
