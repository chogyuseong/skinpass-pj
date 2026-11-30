import type { D1Database } from '@cloudflare/workers-types';

export interface Env {
  DB?: D1Database;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  /** 로컬 개발에서만 허용할 출처 */
  DEV_ORIGIN?: string;
  SCAN_LIMITER?: { limit(options: { key: string }): Promise<{ success: boolean }> };
}
