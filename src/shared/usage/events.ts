/**
 * 사용 횟수 집계에서 받는 이벤트 이름. 서버(worker/routes/usage.ts)와 화면(client/lib/usage.ts)이 함께 쓴다.
 *
 * 날짜별 횟수만 남긴다. 누가 보냈는지, 무엇을 찾았는지(바코드·검색어·점수)는 보내지 않는다.
 * 이름을 더하면 docs/metrics.md의 표, 개인정보 안내(PrivacySheet.tsx), docs/legal/privacy-draft.md를 함께 고친다.
 */
export const USAGE_EVENTS = [
  // 이 기기에서 처음 연 날
  'open_new',
  // 전에 연 적이 있는 기기가 오늘 처음 연 것(하루 한 번)
  'open_return',
  // 바코드를 비춰 등록된 상품을 찾음
  'scan_found',
  // 바코드를 비췄지만 등록되지 않은 상품
  'scan_missing',
  // 이름 검색을 한 번 마침(글자마다가 아니라 결과를 받은 검색어마다)
  'search',
  // 식단을 기록함(상품, 메뉴, 직접 기록 모두)
  'log_saved',
  // 피부 체크인을 남김
  'checkin_saved',
  // 유제품 쉬기 8주를 시작함
  'break_started',
  // 유제품을 먹었는지 답함(답의 내용은 보내지 않는다). 같은 날 답을 바꾸거나 지난 날을 채워도 셈
  'dairy_saved',
  // 음식 사진 결과의 예시를 엶(사진 읽기가 준비되기 전에도)
  'photo_example',
  // 음식 사진을 보내 읽은 답을 받음(음식, 포장지, 알아보지 못함 모두). 사진과 답의 내용은 보내지 않는다
  'photo_read',
  // 피부 사진을 이 기기에 저장함. 이름만 보낸다(사진, 날짜, 장 수는 보내지 않는다)
  'skin_photo_saved',
] as const;

export type UsageEvent = (typeof USAGE_EVENTS)[number];
