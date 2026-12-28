/**
 * 제공자를 불러 사진을 읽는다: 시간 제한, 호출, 응답 검증. 어느 모델이든 여기를 거친다.
 *
 * - 시간 제한은 제공자가 signal을 무시해도 지킨다(기다리지 않고 timeout으로 끝낸다).
 * - 모델의 답은 shared/photo/reading.ts의 parsePhotoReading으로만 앱에 넘긴다. 읽을 수 없으면 invalid.
 * - 오류에는 사진이나 모델의 답을 넣지 않는다. 부르는 쪽(routes/photo.ts)은 kind만 로그에 남긴다.
 * 확인할 테스트: tests/photoWorker.test.ts
 */

import { z } from 'zod';
import { parsePhotoReading, rawPhotoSchema, type PhotoReading } from '../../shared/photo/reading.ts';
import { INSTRUCTION } from './instruction.ts';
import type { PhotoProvider } from './provider.ts';

export const PHOTO_TIMEOUT_MS = 20_000;

export class PhotoError extends Error {
  readonly kind: 'timeout' | 'upstream' | 'invalid';
  constructor(kind: 'timeout' | 'upstream' | 'invalid') {
    super(kind);
    this.name = 'PhotoError';
    this.kind = kind;
  }
}

const SCHEMA = z.toJSONSchema(rawPhotoSchema) as Record<string, unknown>;

export async function readPhoto(provider: PhotoProvider, image: { imageBase64: string; mimeType: 'image/jpeg' }): Promise<PhotoReading> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new PhotoError('timeout'));
    }, PHOTO_TIMEOUT_MS);
  });
  let answer: unknown;
  try {
    answer = await Promise.race([
      provider.read({ ...image, instruction: INSTRUCTION, schema: SCHEMA, signal: controller.signal }),
      timeout,
    ]);
  } catch (error) {
    if (error instanceof PhotoError) throw error;
    throw new PhotoError(controller.signal.aborted ? 'timeout' : 'upstream');
  } finally {
    clearTimeout(timer);
  }
  let raw = answer;
  if (typeof answer === 'string') {
    try { raw = JSON.parse(answer); } catch { throw new PhotoError('invalid'); }
  }
  const reading = parsePhotoReading(raw);
  if (!reading) throw new PhotoError('invalid');
  return reading;
}
