/**
 * 브랜드 이름과 고지 문구. 이름을 바꿀 때는 여기와 index.html, public/manifest.webmanifest를 함께 고친다.
 * disclaimer는 화면 여러 곳에 쓰인다. 포장지 확인 안내는 안전을 위한 문구이므로 지우지 않는다.
 */

export const BRAND = {
  name: 'SkinPass',
  nameKo: '스킨패스',
  tagline: '먹기 전에 확인하는 피부 부하',
  disclaimer:
    '본 분석은 원재료 표기 기준 참고 정보이며, 중증 알레르기·질환자는 반드시 실제 포장지 및 매장에 최종 확인하세요.',
} as const;
