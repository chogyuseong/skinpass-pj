import type { D1Database } from '@cloudflare/workers-types';

export interface Env {
  DB?: D1Database;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  /** 로컬 개발에서만 허용할 출처 */
  DEV_ORIGIN?: string;
  /** 'on'일 때만 사진을 Gemini로 보낸다. */
  PHOTO_SCAN?: string;
  REQUEST_LIMITER?: Env['SCAN_LIMITER'];
  SCAN_LIMITER?: { limit(options: { key: string }): Promise<{ success: boolean }> };
}
