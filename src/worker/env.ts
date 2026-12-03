/**
 * 서버가 받는 설정과 저장소. 모두 없어도 동작해야 하므로 선택 값이다(없으면 내장 시드 사용).
 * 항목을 더하면 wrangler.toml의 기본 환경과 env.staging 양쪽에 더한다. 환경끼리 설정이 이어지지 않는다.
 */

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
  /** 이름 검색의 호출 제한. 글자를 칠 때마다 요청이 가므로 다른 것보다 넉넉하게 둔다. */
  SEARCH_LIMITER?: Env['SCAN_LIMITER'];
  /** 사용 횟수 집계의 호출 제한. 등록 요청의 한도를 쓰지 않도록 따로 둔다. */
  USAGE_LIMITER?: Env['SCAN_LIMITER'];
  SCAN_LIMITER?: { limit(options: { key: string }): Promise<{ success: boolean }> };
  /** 아침 체크인 알림(push/). 공개키와 연락처는 vars, 개인키는 wrangler secret으로 넣는다. 하나라도 없으면 알림을 보내지 않는다. */
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
}
