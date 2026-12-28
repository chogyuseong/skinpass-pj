/**
 * 음식 사진 API(2026-12-28 음식 사진, 설계 docs/superpowers/specs/2026-12-28-food-photo-design.md 3절).
 *   GET  /api/photo/status  { ready: false } | { ready: true, vendor, minAge }. 앱은 이 답으로 저절로 켜진다(다시 빌드하지 않는다).
 *   POST /api/photo         { imageBase64, mimeType: 'image/jpeg' } → { reading }
 *
 * 준비됨 = 등록표에 제공자가 있고(photo/registry.ts) D1이 있다. D1이 없으면 하루 상한을 셀 수 없어 준비되지 않은 것으로 본다.
 * POST의 검사 순서: 준비됨(503) → 출처(403) → 형식(400, 큰 본문 413) → 주소별 한도(429) → 하루 상한(429) → 호출.
 * 비용과 개인정보를 지키기 위한 순서라 바꾸지 않는다. 준비되지 않았으면 본문도 읽지 않는다.
 * - 하루 상한은 usage_events에 한국 날짜와 photo_call로 한 문장에 더하고 센다. 셀 수 없으면(D1 오류, 표 없음) 부르지 않는다.
 *   photo_call은 USAGE_EVENTS에 넣지 않는다. 앱이 /api/usage로 보내 상한을 채울 수 없어야 한다.
 * - 서버에는 사진만 온다. 프로필, 피하는 것, 기록은 받지 않는다. 사진과 모델의 답은 로그에 남기지 않는다(오류의 kind만).
 * 확인할 테스트: tests/photoWorker.test.ts
 */

import { Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import type { Env } from '../env.ts';
import type { ProviderFactory } from '../photo/provider.ts';
import { PROVIDERS, resolveProvider } from '../photo/registry.ts';
import { PhotoError, readPhoto } from '../photo/readPhoto.ts';
import { isForeignOrigin, isLimited } from '../security.ts';
import { koreaDay } from './usage.ts';

// 1.5MB 사진을 base64로 옮기면 약 2MB다.
const MAX_BODY = 2_200_000;
const DEFAULT_DAILY_LIMIT = 200;

const MESSAGE = {
  off: '음식 사진 읽기는 아직 준비 중입니다. 바코드나 이름으로 찾아 보세요.',
  foreign: '허용되지 않은 요청입니다.',
  invalid: '사진을 읽을 수 없습니다. 다시 찍어 주세요.',
  large: '사진 용량이 큽니다. 다시 찍어 주세요.',
  perAddress: '사진을 많이 보냈습니다. 1분 뒤에 다시 시도해 주세요.',
  perDay: '오늘 읽을 수 있는 사진을 모두 썼습니다. 내일 다시 찍어 주세요.',
  timeout: '읽는 데 시간이 너무 오래 걸렸습니다. 다시 찍어 주세요.',
  failed: '사진을 읽지 못했습니다. 잠시 후 다시 찍어 주세요.',
} as const;

const bodySchema = z.object({
  imageBase64: z.string().min(1).regex(/^[A-Za-z0-9+/]+={0,2}$/),
  mimeType: z.literal('image/jpeg'),
});

/** PHOTO_DAILY_LIMIT. 없거나 양의 정수가 아니면 200. */
export function dailyLimit(value: string | undefined): number {
  return value && /^\d+$/.test(value) && Number(value) > 0 ? Number(value) : DEFAULT_DAILY_LIMIT;
}

/** 오늘 부른 수를 하나 더하고 더한 뒤의 수를 돌려준다. 셀 수 없으면 null. */
async function countCall(env: Env): Promise<number | null> {
  try {
    const row = await env.DB!.prepare(
      `INSERT INTO usage_events (day, name, event_count) VALUES (?1, 'photo_call', 1)
       ON CONFLICT (day, name) DO UPDATE SET event_count = event_count + 1
       RETURNING event_count`,
    ).bind(koreaDay()).first<{ event_count: number }>();
    return typeof row?.event_count === 'number' ? row.event_count : null;
  } catch {
    console.warn('photo', 'count');
    return null;
  }
}

export const createPhotoRoute = (providers: Record<string, ProviderFactory> = PROVIDERS) => {
  const ready = (env: Env) => (env.DB ? resolveProvider(env, providers) : null);
  // 본문 크기 검사(bodyLimit)보다 먼저 준비됨과 출처를 본다.
  const gate: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
    if (!ready(c.env)) return c.json({ message: MESSAGE.off }, 503);
    if (isForeignOrigin(c)) return c.json({ message: MESSAGE.foreign }, 403);
    await next();
  };
  return new Hono<{ Bindings: Env }>()
    .get('/status', (c) => {
      const provider = ready(c.env);
      c.header('cache-control', 'no-store');
      return c.json(provider ? { ready: true, vendor: provider.vendor, minAge: provider.minAge } : { ready: false });
    })
    .post('/', gate, bodyLimit({ maxSize: MAX_BODY, onError: (c) => c.json({ message: MESSAGE.large }, 413) }), async (c) => {
      const provider = ready(c.env)!;
      const body = bodySchema.safeParse(await c.req.json().catch(() => null));
      if (!body.success) return c.json({ message: MESSAGE.invalid }, 400);
      if (await isLimited(c, c.env.SCAN_LIMITER)) return c.json({ message: MESSAGE.perAddress }, 429);
      const count = await countCall(c.env);
      if (count === null) return c.json({ message: MESSAGE.off }, 503);
      if (count > dailyLimit(c.env.PHOTO_DAILY_LIMIT)) return c.json({ message: MESSAGE.perDay }, 429);
      try {
        return c.json({ reading: await readPhoto(provider, body.data) });
      } catch (error) {
        const kind = error instanceof PhotoError ? error.kind : 'upstream';
        console.warn('photo', kind);
        return kind === 'timeout' ? c.json({ message: MESSAGE.timeout }, 504) : c.json({ message: MESSAGE.failed }, 502);
      }
    });
};
