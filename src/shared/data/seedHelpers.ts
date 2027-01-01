/**
 * 내장 시드를 만드는 도우미와 공통 문구. seedData.ts, typeExamples.ts, menus.ts가 함께 쓴다.
 *
 * 이 파일은 다른 시드 파일을 불러오지 않는다(순환 import를 막기 위해서다). 시드 파일은 모두 이 파일만 불러온다.
 * scripts/가 node로 .ts를 바로 실행하므로 타입만 지우면 되는 문법만 쓴다(enum, namespace 금지, import에 .ts 확장자).
 */

import type { DairyStatus, FranchiseCategory, FranchiseMenu, Product } from '../types/domain.ts';

/** 처음 넣은 24개 상품의 날짜. 이 날짜를 바꾸면 D1의 값이 시드로 덮이므로 기존 상품의 값은 그대로 둔다. */
export const UPDATED = '2026-11-30';

export const ESTIMATED = '제품 유형 기준 추정 정보입니다. 구매 전 포장지의 원재료명과 알레르기 표시를 확인하세요.';
export const RETAIL = '알레르기 표시는 판매처 표기 기준이며 일부 원재료는 추정입니다. 포장지를 확인하세요.';
export const OFF = '바코드, 원재료, 영양 정보는 이용자 참여 자료인 Open Food Facts(ODbL) 기준입니다. 포장지를 확인하세요.';
export const RETAIL_OFF = '바코드는 Open Food Facts(ODbL), 알레르기 표시는 판매처 표기 기준이며 나머지는 추정입니다. 포장지를 확인하세요.';

/**
 * 특정 상품이 아니라 제품 유형을 나타내는 항목의 브랜드 자리에 쓴다(예: 다크초콜릿 85%).
 * 같은 이름의 실제 상품에는 우유가 들어 있을 수 있으므로 상품처럼 보이게 하지 않고, 바코드도 넣지 않는다.
 * 실제 상품으로 바꿀 때는 새 ID로 추가한다.
 */
export const TYPE_EXAMPLE_BRAND = '제품 유형 예시';
/** 포장 식품의 유형 예시. tests/seedData.test.ts가 "우유가 들어 있을 수 있습니다"가 들어 있는지 검사한다. */
export const TYPE_EXAMPLE = '특정 상품이 아닌 제품 유형의 예시입니다. 같은 종류라도 상품에 따라 우유가 들어 있을 수 있습니다. 포장지를 확인하세요.';
/** 식당에서 먹는 조리 음식의 유형 예시. 포장지가 없으므로 매장에 묻도록 안내한다. */
export const COOKED_EXAMPLE = '특정 식당이나 상품이 아닌 음식 유형의 예시입니다. 조리법에 따라 우유가 들어 있을 수 있습니다. 알레르기가 있다면 매장에 확인하세요.';
/** 가공하지 않은 과일의 유형 예시 */
export const FRESH_EXAMPLE = '특정 상품이 아닌 식품 유형의 예시로, 가공하지 않은 상태 기준입니다. 가공한 상품에는 우유가 들어 있을 수 있습니다. 포장지를 확인하세요.';

export type Seed = Pick<Product, 'id' | 'name' | 'brand' | 'category' | 'rawIngredients' | 'allergyStatement'> &
  Partial<Product>;

export const product = (seed: Seed): Product => ({
  barcode: null,
  crossContaminationText: '',
  sugarG: null,
  transFatG: null,
  carbsG: null,
  fiberG: null,
  cleanAlternativeIds: [],
  affiliateUrl: null,
  sourceNote: ESTIMATED,
  // 내장 시드는 포장지로 확인한 것이 아니므로 항상 비워 둔다.
  milkOnLabel: null,
  verifiedOn: null,
  updatedAt: UPDATED,
  ...seed,
});

export const MENU_SOURCE = '공개된 메뉴 구성을 바탕으로 한 추정치입니다. 알레르기가 있다면 매장에 확인하세요.';

/** 특정 식당이 아닌 음식의 브랜드 자리에 쓴다(generalMenus.ts). */
export const GENERAL_BRAND = '일반 음식';
export const GENERAL_SOURCE = '특정 식당이 아닌, 보통 이렇게 만든다고 보고 어림잡은 정보입니다. 식당마다 재료가 다르니 알레르기가 있다면 매장에 확인하세요.';

/** 브랜드 홈페이지의 알레르기 정보에서 우유가 어떻게 적혀 있는지(officialMenus.ts) */
export type MilkMark = 'milk' | 'maybe' | 'absent';
export const MENU_CHECKED_ON = '2026-12-31';
const ABSENT = '우유 표시가 없습니다';
export const officialSource = (brand: string, mark: MilkMark): string =>
  `${brand} 홈페이지의 알레르기 정보(${MENU_CHECKED_ON} 확인)에 ${{ milk: '우유가 표시되어 있습니다', maybe: '우유가 들어 있을 가능성이 있다고 표시되어 있습니다', absent: ABSENT }[mark]}. 재료가 바뀌거나 같은 주방에서 섞일 수 있으니 알레르기가 있다면 매장에 확인하세요. 점수는 추정치입니다.`;
/** 브랜드의 알레르기 정보에 우유 표시가 없는 메뉴. "유제품 없음"이라는 뜻은 아니므로 dairyStatus는 unverified다. */
export const isMilkAbsent = (m: Pick<FranchiseMenu, 'officialSourceNote'>): boolean => m.officialSourceNote.includes(ABSENT);

/**
 * 외식 메뉴 점수의 눈금. 새 기준을 만들지 않고 엔진의 배점(dairyTaxonomy.ts, skinLoadEngine.ts)과 처음 24개 메뉴에서 쓴 값만 쓴다.
 * - 유제품: 0 없음, 10 미량이거나 들어가는지 불확실, 13 버터·치즈가 앞쪽(미량 10 × 앞 5개 1.3), 22 우유 원료, 29 우유가 주재료(22 × 1.3)
 * - 당: 0, 4(처음 메뉴의 호밀빵), 10·20·28·35(엔진의 당류 g 구간 점수)
 * - 탄수화물: 0, 14 정제 탄수화물, 20 정제 탄수화물이 주재료
 * - 지방: 0, 10 팜유·튀김, 15 트랜스지방 원료, 20 트랜스지방 0.5g 이상
 * tests/seedData.test.ts가 모든 메뉴의 점수가 이 눈금 안에 있는지 검사한다.
 */
export const MENU_SCALE = {
  dairy: [0, 10, 13, 22, 29],
  sugar: [0, 4, 10, 20, 28, 35],
  carb: [0, 14, 20],
  fat: [0, 10, 15, 20],
} as const;

export type Scores = [dairy: number, sugar: number, carb: number, fat: number];
/** 함정 설명과 주문 팁. 대신 고를 메뉴는 menuSwaps.ts가 메뉴 ID로 잇는다(2027-01-01). */
export type Notes = [trap: string, tip: string];

/** 총점과 시너지를 계산해 메뉴를 만든다. 시너지 조건은 엔진의 synergyFor와 같다. */
export function menu(
  id: string, brandName: string, menuName: string, category: FranchiseCategory,
  [dairyScore, sugarScore, carbScore, fatScore]: Scores, dairyStatus: DairyStatus, notes?: Notes,
): FranchiseMenu {
  const synergy = dairyScore >= 15 && sugarScore >= 15 ? 15 : 0;
  return {
    id, brandName, menuName, category, dairyScore, sugarScore, carbScore, fatScore,
    totalScore: Math.min(100, dairyScore + sugarScore + carbScore + fatScore + synergy),
    dairyStatus,
    hiddenTrapNote: notes?.[0] ?? null,
    safeCustomTip: notes?.[1] ?? null,
    cleanSwapMenu: null,
    officialSourceNote: MENU_SOURCE,
  };
}
