/**
 * 메뉴·상품에 붙일 음식 사진 고르기(2026-12-31). 그림 14종으로는 햄버거와 국밥이 같은 그림이어서 사진으로 바꿨다.
 *
 * - 사진은 그 브랜드의 제품이 아니라 같은 종류의 음식이다. 모두 저작권이 없는 것(CC0·퍼블릭 도메인)만 쓴다.
 *   파일은 src/client/assets/food, 출처와 라이선스는 docs/사진출처.md에 있다.
 * - 이름의 낱말로 고르고, 맞는 사진이 없으면 null이다. 그때는 종류 그림(ui/FoodIcon.tsx의 SVG)이 나온다. 다른 음식의 사진을 대신 쓰지 않는다.
 * - 위에서부터 먼저 맞는 것을 쓴다. 뚜렷한 말(치즈케이크)을 넓은 말(케이크)보다 위에 둔다.
 * 확인할 테스트: tests/foodPhoto.test.ts
 */

type Item = { name: string; category: string; brand?: string };

const DONUT: [RegExp, string][] = [[/크림/, 'cream-donut'], [/./, 'donut']];
const BY_BRAND: Record<string, [RegExp, string][]> = {
  배스킨라빈스: [[/./, 'icecream']],
  던킨: DONUT,
  크리스피크림도넛: DONUT,
  동대문엽기떡볶이: [[/김밥/, 'gimbap'], [/./, 'tteokbokki']],
  써브웨이: [[/쿠키/, 'cookie'], [/./, 'sandwich']],
};
// 분류가 뜻을 정하는 곳. 피자의 "포테이토", 버거의 "징거"는 이름만으로 알 수 없다.
const BY_CATEGORY: Record<string, [RegExp, string][]> = {
  pizza: [[/스파게티/, 'pasta-cream'], [/윙|텐더/, 'fried-chicken'], [/페퍼로니/, 'pepperoni-pizza'], [/^치즈$|콰트로/, 'cheese-pizza'], [/./, 'pizza']],
  burger: [
    [/후라이|치즈프라이/, 'fries'], [/해쉬/, 'hash-brown'], [/너겟/, 'chicken-nuggets'], [/^맥윙|바삭킹/, 'fried-chicken'], [/치즈스틱|모짜볼/, 'cheese-sticks'],
    [/어니언링/, 'onion-rings'], [/코울슬로/, 'coleslaw'], [/랩$|트위스터/, 'burrito'], [/머핀/, 'egg-muffin'], [/핫케익/, 'pancake'],
    [/맥플러리|선데이/, 'sundae-ice'], [/콘$/, 'icecream-cone'], [/쉐이크/, 'milkshake'], [/파이$/, 'apple-pie'],
    [/치킨|상하이|크리스피|징거|싸이/, 'chicken-burger'], [/치즈|빅맥|디럭스|콰트로|몬스터|1955/, 'cheeseburger'], [/./, 'burger'],
  ],
  chicken: [[/치즈볼/, 'cheese-sticks'], [/^오리지널$|바사삭|볼케이노|갈비천왕|구이/, 'roast-chicken'], [/양념|레드|허니|교촌|맛초킹|골드킹|갈비|알리오|마요|오리엔탈/, 'yangnyeom'], [/./, 'fried-chicken']],
};

// 알맞은 저작권 없는 사진을 찾지 못한 것(2026-12-31). 아래의 넓은 말(라떼, 냉면)에 걸려 다른 음식의 사진이 붙지 않게 먼저 거른다.
// 순두부찌개, 순대, 찜닭, 칼국수, 잔치국수, 쫄면, 알리오 올리오, 소금빵, 호떡, 곱창구이도 못 찾았고, 걸리는 말이 없어 적지 않았다. 사진을 찾으면 규칙을 더한다.
const NO_PHOTO = /딸기 ?라떼|고구마라떼|곡물라떼|모카|비빔냉면/;
const BY_NAME: [RegExp, string][] = [
  // 분식·한식
  [/치즈버거/, 'cheeseburger'], [/버거$/, 'burger'], [/순대국/, 'soup'], [/떡볶이|라볶이/, 'tteokbokki'], [/김밥/, 'gimbap'], [/핫도그/, 'hotdog'], [/감자튀김/, 'fries'], [/김말이|튀김$/, 'tempura'], [/만두/, 'dumplings'],
  [/어묵탕/, 'eomuk'], [/돌솥|비빔밥|컵밥/, 'bibimbap'], [/김치볶음밥/, 'kimchi-rice'], [/볶음밥/, 'fried-rice'], [/김치찌개|부대찌개|육개장/, 'kimchi-stew'], [/된장찌개/, 'doenjang'],
  [/삼계탕/, 'samgyetang'], [/설렁탕|갈비탕/, 'seolleongtang'], [/국밥|해장국|감자탕/, 'soup'], [/떡국/, 'tteokguk'], [/제육|닭갈비/, 'jeyuk'], [/^불고기$/, 'bulgogi'],
  [/삼겹살/, 'samgyeopsal'], [/돼지갈비/, 'galbi'], [/족발|보쌈/, 'jokbal'], [/잡채/, 'japchae'], [/파전/, 'pajeon'], [/고등어구이/, 'mackerel'], [/계란찜/, 'steamed-egg'], [/샤브/, 'shabu'],
  // 면
  [/냉면/, 'naengmyeon'], [/짜장면/, 'jajangmyeon'], [/짬뽕/, 'jjamppong'], [/쌀국수/, 'pho'], [/우동/, 'udon'], [/소바/, 'soba'], [/라멘/, 'ramen'],
  [/크림 ?파스타|로제 ?파스타|까르보나라 ?스파게티/, 'pasta-cream'], [/토마토 ?파스타$/, 'pasta-tomato'], [/라면$/, 'ramyeon'],
  // 중식·일식·양식
  [/탕수육|꿔바로우/, 'tangsuyuk'], [/마파두부/, 'mapo'], [/마라탕|마라샹궈/, 'malatang'], [/양꼬치/, 'lamb-skewer'], [/돈가스$/, 'tonkatsu'], [/연어덮밥|포케/, 'poke'], [/초밥/, 'sushi'], [/카레라이스/, 'curry'],
  [/오므라이스/, 'omelette'], [/함박/, 'hamburg'], [/스테이크$/, 'steak'], [/샐러드/, 'salad'], [/부리토/, 'burrito'], [/피자/, 'pizza'], [/너겟/, 'chicken-nuggets'], [/양념치킨/, 'yangnyeom'], [/치킨$/, 'fried-chicken'],
  // 빵·디저트
  [/크로플|와플/, 'waffle'], [/크루아상/, 'croissant'], [/베이글/, 'bagel'], [/토스트/, 'toast'], [/바게트/, 'baguette'], [/식빵|호밀빵|브레드/, 'bread'], [/단팥빵/, 'red-bean-bread'], [/사라다빵/, 'sandwich'], [/머핀/, 'muffin'], [/도넛/, 'donut'],
  [/치즈케이크/, 'cheesecake'], [/아이스박스/, 'tiramisu'], [/스트로베리 초콜릿 생크림|케이크$/, 'cake'], [/마카롱/, 'macaron'], [/아이스크림/, 'icecream'], [/쿠키/, 'cookie'], [/빙수/, 'bingsu'], [/탕후루/, 'tanghulu'], [/붕어빵/, 'bungeoppang'],
  // 음료: 우유가 들어가는 이름(라떼)과 아닌 이름을 나눈 것은 보이는 모습 때문이다. 우유 여부는 옆의 표시와 설명이 말한다.
  [/프라푸치노|빽스치노/, 'frappe'], [/녹차라떼|말차/, 'matcha-latte'], [/밀크티|버블티/, 'milk-tea'], [/핫초코|초코라떼/, 'hot-chocolate'],
  [/카푸치노/, 'cappuccino'], [/에스프레소|룽고/, 'espresso'], [/마키아또/, 'caramel-macchiato'], [/콜드 ?브루/, 'cold-brew'], [/라떼|딜라이트/, 'latte'], [/리카노|원조커피/, 'americano'],
  [/^(제로 )?콜라$|코카콜라|펩시/, 'cola'], [/아이스티/, 'iced-tea'], [/에이드/, 'ade'], [/스무디/, 'smoothie'], [/주스/, 'juice'], [/ 티$|녹차|홍차/, 'tea'],
];

const pick = (rules: [RegExp, string][] | undefined, name: string) => rules?.find(([re]) => re.test(name))?.[1];

/** 사진의 이름(파일 이름). 맞는 것이 없으면 null */
export function foodPhoto({ name, category, brand }: Item): string | null {
  // 소스와 과자는 이름에 음식 낱말이 있어도 그 음식이 아니다(크림 파스타 소스, 쌀떡볶이 스낵).
  if (category === 'sauce' || /스낵( |$)/.test(name)) return null;
  const n = name.trim();
  return pick(brand ? BY_BRAND[brand] : undefined, n) ?? pick(BY_CATEGORY[category], n) ?? (NO_PHOTO.test(n) ? null : pick(BY_NAME, n)) ?? null;
}
/** 규칙에 나오는 사진 이름 전체(테스트가 파일이 모두 있는지 본다) */
export const FOOD_PHOTO_KEYS: readonly string[] = [...new Set([...Object.values(BY_BRAND), ...Object.values(BY_CATEGORY), BY_NAME].flat().map(([, key]) => key))];
