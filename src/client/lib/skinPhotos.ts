/**
 * 피부 사진(2026-12-28 음식 사진, 설계 docs/superpowers/specs/2026-12-28-food-photo-design.md 7절).
 * 주에 한 번쯤 같은 각도로 찍어 나란히 본다. 사진은 이 기기의 IndexedDB(데이터베이스 skinpass-photos, 저장소 skin)에만 있다.
 * - 서버로 보내지 않고, AI로 읽거나 점수를 매기지 않는다. fetch, 오류 보고, 사용 이벤트에 사진이나 날짜를 넣지 않는다.
 * - 하루 한 장(day가 열쇠, 같은 날은 바꾼다), 52장까지. 저절로 지우지 않는다. "모든 기록 지우기"가 clearSkinPhotos를 부른다.
 * - 내보내기 파일(lib/backup.ts)에는 크기 때문에 넣지 않는다. 비교 창에서 한 장씩 내려받을 수 있다.
 * - 처음 저장할 때 브라우저에 오래 남겨 달라고 한 번 묻는다(navigator.storage.persist). 거절해도 저장한다.
 * - 사진은 긴 변 1080px JPEG로 줄여 저장한다. 앞 카메라 영상은 화면에서만 거울처럼 뒤집고 저장은 뒤집지 않는다.
 * 확인할 테스트: tests/skinPhotos.test.ts, tests/skinPhotoCard.test.tsx
 */

import { fitWithin } from './imageCompress.ts';

export interface SkinPhoto { day: string; takenAt: string; bytes: ArrayBuffer; type: 'image/jpeg' }
export const MAX_SKIN_PHOTOS = 52;
export const SKIN_PHOTO_EDGE = 1080;

const DB_NAME = 'skinpass-photos';
const STORE = 'skin';

/** unavailable: 이 브라우저에서 IndexedDB를 열 수 없다. failed: 저장·읽기에 실패했다(저장 공간 부족 포함). */
export class SkinPhotoError extends Error {
  readonly kind: 'unavailable' | 'failed';
  constructor(kind: 'unavailable' | 'failed', cause?: unknown) {
    super(kind === 'unavailable' ? '이 브라우저에서는 사진을 저장할 수 없습니다.' : '사진을 저장하지 못했습니다.', { cause });
    this.name = 'SkinPhotoError';
    this.kind = kind;
  }
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      if (typeof indexedDB === 'undefined' || !indexedDB) throw new Error('no indexedDB');
      request = indexedDB.open(DB_NAME, 1);
    } catch (error) {
      reject(new SkinPhotoError('unavailable', error));
      return;
    }
    request.onupgradeneeded = () => { request.result.createObjectStore(STORE, { keyPath: 'day' }); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new SkinPhotoError('unavailable', request.error));
    request.onblocked = () => reject(new SkinPhotoError('unavailable'));
  });
}

/** 저장소 하나를 열어 일을 하고, 거래가 끝난 뒤(complete) 값을 돌려준다. 쓰기 실패(QuotaExceededError)는 거래의 오류로 온다. */
async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      let value: T | undefined;
      let tx: IDBTransaction;
      try {
        tx = db.transaction(STORE, mode);
        const request = work(tx.objectStore(STORE));
        if (request) request.onsuccess = () => { value = request.result; };
      } catch (error) {
        reject(new SkinPhotoError('failed', error));
        return;
      }
      tx.oncomplete = () => resolve(value);
      tx.onerror = () => reject(new SkinPhotoError('failed', tx.error));
      tx.onabort = () => reject(new SkinPhotoError('failed', tx.error));
    });
  } finally {
    db.close();
  }
}

export async function listSkinPhotos(): Promise<SkinPhoto[]> {
  const all = (await run<SkinPhoto[]>('readonly', (s) => s.getAll())) ?? [];
  return all.sort((a, b) => a.day.localeCompare(b.day));
}

export async function countSkinPhotos(): Promise<number> {
  return (await run<number>('readonly', (s) => s.count())) ?? 0;
}

/** 같은 날은 바꾼다. 이미 52장이고 새 날이면 저장하지 않고 'full'. 실패하면 SkinPhotoError를 던진다. */
export async function saveSkinPhoto(photo: SkinPhoto): Promise<'saved' | 'full'> {
  const days = ((await run<IDBValidKey[]>('readonly', (s) => s.getAllKeys())) ?? []).map(String);
  if (!days.includes(photo.day) && days.length >= MAX_SKIN_PHOTOS) return 'full';
  if (days.length === 0) await navigator.storage?.persist?.().catch(() => false);
  await run('readwrite', (s) => { s.put(photo); });
  return 'saved';
}

export async function deleteSkinPhoto(day: string): Promise<void> {
  await run('readwrite', (s) => { s.delete(day); });
}

/** 모두 지운다. IndexedDB를 열 수 없는 브라우저에는 지울 사진도 없으므로 그대로 끝난다. */
export async function clearSkinPhotos(): Promise<void> {
  try {
    await run('readwrite', (s) => { s.clear(); });
  } catch (error) {
    if (error instanceof SkinPhotoError && error.kind === 'unavailable') return;
    throw error;
  }
}

/** 화면에 보여 줄 Blob. 만든 object URL은 부르는 쪽이 거둔다. */
export const photoBlob = (p: SkinPhoto) => new Blob([p.bytes], { type: p.type });

/** 영상의 지금 장면이나 고른 사진을 긴 변 1080px JPEG로 줄인다. 뒤집지 않는다(앞 카메라의 거울 모양은 화면에서만). */
export async function toSkinJpeg(source: Blob | HTMLVideoElement): Promise<Blob> {
  const image = source instanceof Blob ? await createImageBitmap(source, { imageOrientation: 'from-image' }) : source;
  const size = image instanceof ImageBitmap ? fitWithin(image.width, image.height, SKIN_PHOTO_EDGE) : fitWithin(image.videoWidth, image.videoHeight, SKIN_PHOTO_EDGE);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('canvas unavailable');
  context.drawImage(image, 0, 0, size.width, size.height);
  if (image instanceof ImageBitmap) image.close();
  return new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/jpeg', 0.85));
}
