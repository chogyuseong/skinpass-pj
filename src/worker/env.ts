/**
 * 서버가 받는 설정과 저장소. 모두 없어도 동작해야 하므로 선택 값이다(없으면 내장 시드 사용).
 * 항목을 더하면 wrangler.toml의 기본 환경과 env.staging 양쪽에 더한다. 환경끼리 설정이 이어지지 않는다.
 */

import type { D1Database } from '@cloudflare/workers-types';

export interface Env {
  DB?: D1Database;
  /** 로컬 개발에서만 허용할 출처 */
  DEV_ORIGIN?: string;
  /**
   * 음식 사진 모델(photo/registry.ts). PHOTO_PROVIDER는 등록표의 이름, PHOTO_API_KEY는 wrangler secret, PHOTO_MODEL은 그 업체의 모델 이름.
   * 하나라도 없거나 DB가 없으면 사진을 밖으로 보내지 않는다. PHOTO_DAILY_LIMIT는 서비스 전체의 하루 상한(기본 200).
   */
  PHOTO_PROVIDER?: string;
  PHOTO_API_KEY?: string;
  PHOTO_MODEL?: string;
  PHOTO_DAILY_LIMIT?: string;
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
