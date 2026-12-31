/**
 * 메뉴·상품이 어떤 종류의 음식인지. 목록에 붙는 그림(ui/FoodIcon.tsx)을 고르는 데만 쓴다(2026-12-25).
 * 카페·외식 목록이 비슷한 글자 줄로만 보여 훑어보기 어려웠다. 그림으로 종류를 먼저 알아보게 한다.
 *
 * 정하는 순서
 * 1. 브랜드가 그 자체로 종류인 곳(배스킨라빈스, 던킨 등). 메뉴 이름("엄마는 외계인")에 낱말이 없어서다.
 * 2. 이름의 낱말(뚜렷한 것부터: 떡볶이 → 김밥 → 면 → 차 → 커피 → 도넛 → 빵 → 케이크 → 아이스크림 → 치킨 → 음료).
 * 3. 메뉴 분류(카페·치킨·베이커리)와, 마시는 것·빵·면처럼 뚜렷한 상품 분류.
 * 4. 이름의 흔한 낱말(과자류, 식사류).
 * 5. 나머지 상품 분류. 맞는 그림이 없으면 etc(기본 그림). 서버에만 있는 상품의 모르는 분류도 etc가 되어 그림이 비지 않는다.
 *
 * 2026-12-31부터 이름에 맞는 사진(foodPhoto.ts)이 있으면 사진이 먼저 보이고, 이 그림은 사진이 없을 때 쓴다.
 * 그림은 우유 여부를 말하지 않는다. 아메리카노와 라떼는 같은 coffee이고, 우유·두유도 같은 drink다.
 * 상표 모양이나 브랜드 색을 흉내 내지 않는다(브랜드는 종류를 고르는 데만 쓴다). 확인할 테스트: tests/foodKind.test.ts
 */

import { foodPhoto } from './foodPhoto.ts';

export const FOOD_KINDS = ['coffee', 'tea', 'drink', 'chicken', 'bread', 'donut', 'cake', 'icecream', 'rice-cake', 'noodle', 'gimbap', 'snack', 'meal', 'etc'] as const;
export type FoodKind = (typeof FOOD_KINDS)[number];

const BRAND_KIND: Record<string, FoodKind> = { 배스킨라빈스: 'icecream', 던킨: 'donut', 크리스피크림도넛: 'donut' };

// 뚜렷한 낱말. 위에서부터 먼저 맞는 것을 쓴다("까르보불닭볶음면"은 닭보다 면, "녹차라떼"는 라떼보다 차).
const SPECIFIC: [RegExp, FoodKind][] = [
  [/떡볶이|라볶이|가래떡|인절미|떡국|^떡$/, 'rice-cake'],
  [/김밥/, 'gimbap'],
  [/라면|누들|면$|면 |냉면|쫄면|국수|우동|소바|짬뽕|스파게티|파스타(?! ?소스)/, 'noodle'],
  [/녹차|말차|밀크티|홍차|티(\s|$)|티백|차(\s|$)/, 'tea'],
  [/커피|아메리카노|리카노|라떼|카푸치노|에스프레소|콜드 ?브루|마키아또|모카|룽고|프라푸치노|빽스치노|딜라이트/, 'coffee'],
  [/도넛|글레이즈드|훼션드/, 'donut'],
  [/빵|크루아상|바게트|베이글|토스트|머핀|카스텔라|샌드위치|브레드/, 'bread'],
  [/케이크|생크림|아이스박스/, 'cake'],
  [/아이스크림|샤베트|젤라또/, 'icecream'],
  [/치킨|닭|후라이드|너겟|콤보|뿌링|윙/, 'chicken'],
  [/음료|콜라|사이다|주스|우유|두유|요구르트|요거트|탄산수|식혜|에이드|드링크|가공유/, 'drink'],
];

// 흔한 낱말. 분류가 뚜렷하지 않을 때만 본다("초코에몽"은 초코보다 가공유 분류가 먼저다).
const GENERIC: [RegExp, FoodKind][] = [
  [/칩|과자|쿠키|스낵|팝콘|초콜릿|초코|견과|아몬드|땅콩|핫도그|김말이|캔디|젤리|시리얼|그래놀라|바$/, 'snack'],
  [/밥|찌개|버거|피자|만두|볶음|불고기|구이|수프|카레|순대|보쌈|삼겹살|갈비|국$|탕$/, 'meal'],
];

// 메뉴 분류와 뚜렷한 상품 분류(이름의 흔한 낱말보다 먼저 본다)
const STRONG_CATEGORY: Record<string, FoodKind> = {
  cafe: 'coffee', chicken: 'chicken', bakery: 'bread',
  coffee: 'coffee', tea: 'tea', beverage: 'drink', dairy: 'drink', 'plant-milk': 'drink',
  'ice-cream': 'icecream', ramen: 'noodle', noodle: 'noodle', 'rice-cake': 'rice-cake',
};

// 나머지 상품 분류. 여기도 없으면 etc. 소스·양념(sauce)과 과일(fruit)은 맞는 그림이 없어 etc다.
const WEAK_CATEGORY: Record<string, FoodKind> = {
  bunsik: 'meal', burger: 'meal', pizza: 'meal', snack: 'snack', confectionery: 'snack', nuts: 'snack', cereal: 'snack',
  meat: 'meal', frozen: 'meal', meal: 'meal', seafood: 'meal', dish: 'meal', 'fast-food': 'meal', side: 'meal', protein: 'meal',
};

const first = (rules: [RegExp, FoodKind][], name: string) => rules.find(([re]) => re.test(name))?.[1];

export function foodKind(item: { name: string; category: string; brand?: string }): FoodKind {
  const name = item.name.trim();
  return (item.brand ? BRAND_KIND[item.brand] : undefined)
    ?? first(SPECIFIC, name)
    ?? STRONG_CATEGORY[item.category]
    ?? first(GENERIC, name)
    ?? WEAK_CATEGORY[item.category]
    ?? 'etc';
}

/**
 * 마시는 것의 맛. 컵·병 그림 안의 색만 바꾼다(ui/FoodIcon.tsx). 카페 첫 화면이 모두 같은 컵 그림이라 훑어보기 어려웠다(2026-12-25).
 * 이름에 맛이 드러날 때만 고른다. 커피와 라떼, 우유와 두유는 맛이 아니라 우유 여부의 차이라 고르지 않는다(null, 기본 색).
 * 그래서 "딸기 라떼"와 "딸기 스무디"는 같은 색이고, "카페 라떼"와 "아메리카노"도 같은 색이다. 색은 우유 여부를 말하지 않는다.
 */
export const DRINK_FLAVORS = ['strawberry', 'choco', 'purple', 'citrus', 'matcha', 'grain'] as const;
export type DrinkFlavor = (typeof DRINK_FLAVORS)[number];
const FLAVOR: [RegExp, DrinkFlavor][] = [
  [/말차|녹차/, 'matcha'],
  [/딸기|스트로베리/, 'strawberry'],
  [/초코|초콜릿|모카|코코아/, 'choco'],
  [/고구마|타로|자색|블루베리/, 'purple'],
  [/자몽|유자|레몬|오렌지|한라봉|청귤|귤/, 'citrus'],
  [/곡물|토피넛|캐러멜|카라멜|흑당|미숫가루|인절미|오곡/, 'grain'],
];
const DRINK_KINDS: readonly FoodKind[] = ['coffee', 'tea', 'drink'];

/** 그림 한 벌: 종류와 (마시는 것이면) 맛, 맞는 사진이 있으면 사진 이름. FoodIcon에 그대로 넘긴다. */
export function foodArt(item: { name: string; category: string; brand?: string }): { kind: FoodKind; flavor?: DrinkFlavor; photo?: string } {
  const kind = foodKind(item);
  const flavor = DRINK_KINDS.includes(kind) ? FLAVOR.find(([re]) => re.test(item.name))?.[1] : undefined;
  const photo = foodPhoto(item);
  return { kind, ...(flavor && { flavor }), ...(photo && { photo }) };
}
