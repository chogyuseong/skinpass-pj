/**
 * 음식 사진을 서버로 보내고 읽은 답을 받는다(2026-12-28 음식 사진, 설계 docs/superpowers/specs/2026-12-28-food-photo-design.md 5절).
 *
 * - usePhotoStatus: 서버에 읽을 모델이 있는지. 다시 빌드하지 않고 서버의 답으로 저절로 켜진다. 한 시간 동안 다시 묻지 않고,
 *   확인하기 전이거나 묻지 못했으면 준비되지 않은 것(ready: false)으로 본다. 그래서 사진을 보내는 길은 서버가 "준비됨"이라고 답한 뒤에만 열린다.
 * - readPhoto: 줄인 JPEG(lib/imageCompress.ts)만 보낸다. 25초를 넘거나 부르는 쪽이 끊으면(signal) 요청을 끊는다.
 *   답은 photoReadingSchema로 다시 검증한다. 맞지 않으면 결과를 열지 않는다.
 * - QueryClientProvider 밖(프로필만 그리는 시험 등)에서도 쓸 수 있게, 공급자가 없으면 이 파일의 예비 QueryClient를 쓴다.
 * 확인할 테스트: tests/photoFlow.test.tsx
 */

import { QueryClient, QueryClientContext, useQuery } from '@tanstack/react-query';
import { useContext } from 'react';
import { z } from 'zod';
import { photoReadingSchema, type PhotoReading } from '../../shared/photo/reading.ts';
import { ApiError } from './api.ts';

export type PhotoStatus = { ready: false } | { ready: true; vendor: string; minAge: number | null };

const NOT_READY: PhotoStatus = { ready: false };
export const PHOTO_TIMEOUT_MS = 25_000;
const STATUS_TIMEOUT_MS = 4000;
const FAILED = '사진을 읽지 못했습니다. 잠시 후 다시 찍어 주세요.';

const statusSchema = z.union([
  z.object({ ready: z.literal(true), vendor: z.string().min(1).max(60), minAge: z.number().int().positive().max(30).nullable() }),
  z.object({ ready: z.literal(false) }),
]);

async function fetchStatus(): Promise<PhotoStatus> {
  try {
    const response = await fetch('/api/photo/status', { signal: AbortSignal.timeout(STATUS_TIMEOUT_MS) });
    const parsed = statusSchema.safeParse(await response.json());
    return response.ok && parsed.success ? parsed.data : NOT_READY;
  } catch {
    return NOT_READY;
  }
}

const fallbackClient = new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } });

/** known: 서버의 답을 받았는지(받기 전에는 ready가 늘 false다). */
export function usePhotoStatus(): PhotoStatus & { known: boolean } {
  const client = useContext(QueryClientContext) ?? fallbackClient;
  const { data } = useQuery({ queryKey: ['photo-status'], queryFn: fetchStatus, staleTime: 3_600_000, retry: false, refetchOnWindowFocus: false }, client);
  return data ? { ...data, known: true } : { ...NOT_READY, known: false };
}

/** 사진 한 장을 읽는다. 실패하면 사용자에게 보여 줄 문구를 담은 ApiError를 던진다. 끊으면 AbortError가 그대로 나간다. */
export async function readPhoto(image: { imageBase64: string; mimeType: 'image/jpeg' }, signal: AbortSignal): Promise<PhotoReading> {
  const controller = new AbortController();
  const stop = () => controller.abort();
  signal.addEventListener('abort', stop);
  if (signal.aborted) stop();
  const timer = setTimeout(stop, PHOTO_TIMEOUT_MS);
  try {
    let response: Response;
    try {
      response = await fetch('/api/photo', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ imageBase64: image.imageBase64, mimeType: image.mimeType }), signal: controller.signal,
      });
    } catch (error) {
      if (signal.aborted) throw error;
      throw new ApiError(0, controller.signal.aborted ? '읽는 데 시간이 너무 오래 걸렸습니다. 다시 찍어 주세요.' : '연결 상태를 확인한 뒤 다시 시도해 주세요.');
    }
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const message = (body as { message?: unknown } | null)?.message;
      throw new ApiError(response.status || 502, typeof message === 'string' ? message : FAILED);
    }
    const parsed = photoReadingSchema.safeParse((body as { reading?: unknown } | null)?.reading);
    if (!parsed.success) throw new ApiError(502, FAILED);
    return parsed.data;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
}
