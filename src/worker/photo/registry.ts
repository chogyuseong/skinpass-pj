/**
 * 음식 사진 모델의 등록표. 지금은 비어 있다(모델은 나중에 고른다, 결정 docs/decisions/0006).
 * 비어 있으면 /api/photo/status가 { ready: false }를 답하고, 앱은 "준비 중"과 예시 화면만 보인다.
 * 실제 사진에 예시 값을 붙이는 제공자를 여기에 넣지 않는다. 시험용 가짜 제공자는 테스트 파일 안에만 둔다.
 * 확인할 테스트: tests/photoWorker.test.ts
 */

import type { Env } from '../env.ts';
import type { PhotoProvider, ProviderFactory } from './provider.ts';

export const PROVIDERS: Record<string, ProviderFactory> = {};

/** 이름이 없거나 등록표에 없는 이름이거나 키가 없으면 null. */
export function resolveProvider(env: Env, providers: Record<string, ProviderFactory> = PROVIDERS): PhotoProvider | null {
  const name = env.PHOTO_PROVIDER;
  const apiKey = env.PHOTO_API_KEY;
  // Object.hasOwn: "toString" 같은 이름이 객체의 기본 속성으로 잡히지 않게 한다.
  if (!name || !apiKey || !Object.hasOwn(providers, name)) return null;
  return providers[name]!({ apiKey, model: env.PHOTO_MODEL || undefined });
}
