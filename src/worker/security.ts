/**
 * 쓰기 요청과 검색을 받는 API가 함께 쓰는 보호 장치.
 */

import type { Context } from 'hono';
import type { Env } from './env.ts';

type AppContext = Context<{ Bindings: Env }>;

/** 브라우저에서 온 다른 출처의 쓰기 요청을 막는다. */
export function isForeignOrigin(c: AppContext): boolean {
  const origin = c.req.header('origin');
  return Boolean(origin) && origin !== new URL(c.req.url).origin && origin !== c.env.DEV_ORIGIN;
}

export async function isLimited(c: AppContext, limiter: Env['SCAN_LIMITER']): Promise<boolean> {
  if (!limiter) return false;
  return !(await limiter.limit({ key: c.req.header('cf-connecting-ip') ?? 'unknown' })).success;
}
