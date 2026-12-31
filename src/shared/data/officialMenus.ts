/**
 * 햄버거·샌드위치·피자 브랜드의 메뉴(2026-12-31에 더함).
 *
 * 우유 여부의 근거
 * - 맥도날드, 버거킹, 도미노피자, 써브웨이는 홈페이지의 알레르기 정보를 2026-12-31에 읽고 그대로 옮겼다(docs/메뉴출처.md).
 *   milk: 우유가 표시됨 → contains / maybe: "포함 가능성 있음"(써브웨이 ★) → unverified / absent: 우유 표시가 없음 → unverified
 * - absent를 none으로 두지 않는다. 같은 주방에서 섞이거나 재료가 바뀔 수 있어 "유제품 없음"이라고 단정하지 않는다(PRODUCT.md).
 *   대신 출처 문구에 "우유 표시가 없습니다"라고 적고, 함정 설명을 붙이지 않는다(seedHelpers.ts의 isMilkAbsent).
 * - 롯데리아, KFC, 맘스터치, 피자헛은 알레르기 표를 읽지 못해 지금까지처럼 추정이다(guess). 피자헛은 치즈가 주재료라 contains다.
 *
 * 점수는 모두 추정이다. 눈금은 seedHelpers.ts의 MENU_SCALE만 쓴다. 버거킹의 당은 홈페이지의 당류 g을 엔진의 구간에 넣었다.
 * 한 줄에 이름, 종류, 우유 근거, 검색어 별칭을 함께 적는다(searchAliases.ts가 합친다).
 */

import type { FranchiseCategory, FranchiseMenu } from '../types/domain.ts';
import { MENU_SOURCE, menu, officialSource, type MilkMark, type Notes, type Scores } from './seedHelpers.ts';

const CHECK = '(우유 성분은 매장에 확인)';
const PLAIN_BURGER = `치즈 없는 버거${CHECK}`;

type Kind = { scores: Scores; notes?: Notes };
const KIND = {
  /** 치즈만 빼면 우유 표시가 없는 같은 버거가 있는 것 */
  addedCheese: { scores: [13, 10, 20, 0], notes: ['같은 버거에 치즈를 더한 메뉴입니다. 치즈가 유제품입니다.', '치즈를 빼 달라고 하세요. 알레르기가 있다면 빵과 소스도 매장에 확인하세요.', PLAIN_BURGER] },
  addedCheeseSmall: { scores: [13, 0, 20, 0], notes: ['같은 버거에 치즈를 더한 메뉴입니다. 치즈가 유제품입니다.', '치즈를 빼 달라고 하세요. 알레르기가 있다면 빵과 소스도 매장에 확인하세요.', PLAIN_BURGER] },
  milkBurger: { scores: [13, 10, 20, 0], notes: ['치즈, 소스, 빵 가운데 우유가 든 재료가 있습니다.', '어느 재료에 우유가 들었는지는 표에 나오지 않으므로 매장에 물어보세요.', PLAIN_BURGER] },
  milkBurgerSweet: { scores: [13, 20, 20, 0], notes: ['치즈, 소스, 빵 가운데 우유가 든 재료가 있고 소스에 당이 있습니다.', '어느 재료에 우유가 들었는지는 표에 나오지 않으므로 매장에 물어보세요.', PLAIN_BURGER] },
  milkFriedBurger: { scores: [13, 10, 20, 10], notes: ['튀긴 패티에 치즈나 소스가 더해지고, 우유가 든 재료가 있습니다.', '어느 재료에 우유가 들었는지는 표에 나오지 않으므로 매장에 물어보세요.', PLAIN_BURGER] },
  burger: { scores: [0, 10, 20, 0] },
  burgerSmall: { scores: [0, 0, 20, 0] },
  friedBurger: { scores: [0, 10, 20, 10] },
  /** 알레르기 표를 읽지 못한 브랜드의 버거 */
  guessBurger: { scores: [10, 10, 20, 0], notes: ['빵과 소스에 우유 성분이 들어갈 수 있습니다.', '빵과 소스의 우유 성분을 매장에 물어보세요.', PLAIN_BURGER] },
  guessFriedBurger: { scores: [10, 10, 20, 10], notes: ['빵과 소스, 튀김옷에 우유 성분이 들어갈 수 있습니다.', '빵, 소스, 튀김옷의 우유 성분을 매장에 물어보세요.', PLAIN_BURGER] },
  guessCheeseBurger: { scores: [13, 10, 20, 10], notes: ['치즈가 유제품이고, 빵과 소스에도 우유 성분이 들어갈 수 있습니다.', '빵과 소스의 우유 성분을 매장에 묻고 다른 버거를 고르세요.', PLAIN_BURGER] },
  fried: { scores: [0, 0, 20, 10] },
  fries: { scores: [0, 0, 0, 10] },
  onionRing: { scores: [0, 10, 20, 10] },
  sweetSide: { scores: [0, 10, 0, 0] },
  applePie: { scores: [0, 20, 20, 10] },
  cheeseSide: { scores: [29, 0, 20, 10], notes: ['치즈가 주재료인 튀김입니다.', '치즈가 주재료라 우유를 뺄 수 없습니다. 다른 사이드를 고르세요.', `감자튀김${CHECK}`] },
  cheeseFries: { scores: [13, 0, 0, 10], notes: ['감자튀김에 치즈 소스가 올라갑니다.', '치즈 소스 없는 감자튀김을 고르세요.', `감자튀김${CHECK}`] },
  muffin: { scores: [13, 0, 20, 0], notes: ['치즈와 빵 등에 우유가 든 재료가 있습니다.', '어느 재료에 우유가 들었는지는 표에 나오지 않으므로 매장에 물어보세요.', PLAIN_BURGER] },
  hotcake: { scores: [13, 28, 20, 0], notes: ['반죽에 우유가 들어가고 시럽의 당이 더해집니다.', '반죽의 우유는 뺄 수 없습니다. 다른 메뉴를 고르세요.', PLAIN_BURGER] },
  iceCream: { scores: [29, 35, 0, 0], notes: ['우유가 주재료이고 당이 많습니다.', '우유를 뺄 수 없으므로 다른 메뉴를 고르세요.', '아메리카노'] },
  /** 써브웨이: 위트빵과 기본 채소 기준. 치즈와 소스는 따로 고른다 */
  sub: { scores: [10, 10, 20, 0], notes: ['빵에 우유가 들어 있을 가능성이 있다고 표시되어 있습니다. 치즈와 랜치·허니 머스터드 소스에는 우유가 들어 있습니다.', '치즈를 빼고, 우유 표시가 없는 통밀 랩으로 바꿀 수 있는지 물어보세요.', `통밀 랩${CHECK}`] },
  subMilk: { scores: [13, 10, 20, 0], notes: ['속 재료에 우유가 표시되어 있고, 빵에도 들어 있을 수 있습니다.', '속 재료의 우유는 뺄 수 없으므로 다른 속 재료를 고르세요.', `통밀 랩${CHECK}`] },
  cookie: { scores: [13, 20, 20, 0], notes: ['반죽과 초콜릿에 우유와 당이 들어갑니다.', '우유를 뺄 수 없으므로 다른 메뉴를 고르세요.', '아메리카노'] },
  pizza: { scores: [29, 10, 20, 0], notes: ['치즈가 주재료이고, 도우에도 우유가 들어갈 수 있습니다.', '치즈가 주재료라 우유를 뺄 수 없습니다. 다른 메뉴를 고르세요.', PLAIN_BURGER] },
  sweetPizza: { scores: [29, 20, 20, 0], notes: ['치즈가 주재료이고, 고구마나 양념의 단맛이 더해집니다.', '치즈가 주재료라 우유를 뺄 수 없습니다. 다른 메뉴를 고르세요.', PLAIN_BURGER] },
  creamPasta: { scores: [29, 0, 20, 0], notes: ['소스에 우유와 치즈가 들어갑니다.', '소스의 우유는 뺄 수 없으므로 다른 메뉴를 고르세요.', PLAIN_BURGER] },
  milkTender: { scores: [10, 0, 20, 10], notes: ['튀김옷이나 양념에 우유가 표시되어 있습니다.', '튀김옷의 우유는 뺄 수 없으므로 다른 사이드를 고르세요.', `핫윙${CHECK}`] },
  wing: { scores: [0, 0, 0, 0] },
} satisfies Record<string, Kind>;

type Mark = MilkMark | 'guess-milk' | 'guess';
type Line = [id: string, name: string, kind: keyof typeof KIND, mark: Mark, aliases: string];

const BRANDS: [prefix: string, brand: string, category: FranchiseCategory, common: string[], lines: Line[]][] = [
  ['mcd', '맥도날드', 'burger', ['맥날', '맥도널드'], [
    ['bigmac', '빅맥', 'milkBurger', 'milk', 'mcdonalds big mac'],
    ['shanghai', '맥스파이시 상하이 버거', 'friedBurger', 'absent', 'mcdonalds mcspicy shanghai burger'],
    ['1955', '1955 버거', 'milkBurger', 'milk', 'mcdonalds 1955 burger'],
    ['mcchicken', '맥치킨', 'friedBurger', 'absent', 'mcdonalds mcchicken'],
    ['mcchicken-mozz', '맥치킨 모짜렐라', 'milkFriedBurger', 'milk', 'mcdonalds mcchicken mozzarella'],
    ['bulgogi', '불고기버거', 'burger', 'absent', 'mcdonalds bulgogi burger'],
    ['double-bulgogi', '더블 불고기버거', 'milkBurger', 'milk', 'mcdonalds double bulgogi burger'],
    ['shushu', '슈슈버거', 'milkFriedBurger', 'milk', 'mcdonalds shrimp burger'],
    ['shubi', '슈비버거', 'milkFriedBurger', 'milk', 'mcdonalds shrimp beef burger'],
    ['quarter', '쿼터파운더 치즈', 'milkBurger', 'milk', 'mcdonalds quarter pounder cheese'],
    ['double-quarter', '더블 쿼터파운더 치즈', 'milkBurger', 'milk', 'mcdonalds double quarter pounder cheese'],
    ['btd', '베이컨 토마토 디럭스', 'milkBurger', 'milk', 'mcdonalds bacon tomato deluxe'],
    ['hamburger', '햄버거', 'burger', 'absent', 'mcdonalds hamburger'],
    ['cheeseburger', '치즈버거', 'addedCheese', 'milk', 'mcdonalds cheeseburger'],
    ['double-cheeseburger', '더블 치즈버거', 'addedCheese', 'milk', 'mcdonalds double cheeseburger'],
    ['crispy-deluxe', '맥크리스피 치킨 디럭스', 'milkFriedBurger', 'milk', 'mcdonalds mccrispy deluxe'],
    ['crispy-classic', '맥크리스피 치킨 클래식', 'milkFriedBurger', 'milk', 'mcdonalds mccrispy classic'],
    ['fries', '후렌치 후라이', 'fries', 'absent', 'mcdonalds french fries|감자튀김'],
    ['nuggets', '맥너겟', 'fried', 'absent', 'mcdonalds mcnuggets chicken nuggets'],
    ['wing', '맥윙', 'fried', 'absent', 'mcdonalds mcwing'],
    ['cheesestick', '골든 모짜렐라 치즈스틱', 'cheeseSide', 'milk', 'mcdonalds mozzarella cheese sticks'],
    ['hashbrown', '해쉬 브라운', 'fries', 'absent', 'mcdonalds hash brown'],
    ['coleslaw', '코울슬로', 'sweetSide', 'absent', 'mcdonalds coleslaw'],
    ['snackwrap', '상하이 치킨 스낵랩', 'fried', 'absent', 'mcdonalds chicken snack wrap'],
    ['egg-muffin', '에그 맥머핀', 'muffin', 'milk', 'mcdonalds egg mcmuffin'],
    ['sausage-muffin', '소시지 에그 맥머핀', 'muffin', 'milk', 'mcdonalds sausage egg mcmuffin'],
    ['hotcake', '핫케익', 'hotcake', 'milk', 'mcdonalds hotcakes pancake'],
    ['mcflurry', '오레오 맥플러리', 'iceCream', 'milk', 'mcdonalds oreo mcflurry'],
    ['cone', '아이스크림콘', 'iceCream', 'milk', 'mcdonalds ice cream cone'],
    ['sundae', '초코 선데이 아이스크림', 'iceCream', 'milk', 'mcdonalds chocolate sundae'],
    ['shake', '바닐라 쉐이크', 'iceCream', 'milk', 'mcdonalds vanilla shake'],
    ['applepie', '애플 파이', 'applePie', 'absent', 'mcdonalds apple pie'],
  ]],
  ['bk', '버거킹', 'burger', [], [
    ['whopper', '와퍼', 'burger', 'absent', 'burger king whopper'],
    ['cheese-whopper', '치즈와퍼', 'addedCheese', 'milk', 'burger king cheese whopper'],
    ['bulgogi-whopper', '불고기와퍼', 'burger', 'absent', 'burger king bulgogi whopper'],
    ['shrimp-whopper', '통새우와퍼', 'milkBurger', 'milk', 'burger king shrimp whopper'],
    ['bacon-whopper', '베이컨치즈와퍼', 'milkBurger', 'milk', 'burger king bacon cheese whopper'],
    ['quattro', '콰트로치즈와퍼', 'milkBurger', 'milk', 'burger king quattro cheese whopper'],
    ['monster', '몬스터와퍼', 'milkFriedBurger', 'milk', 'burger king monster whopper'],
    ['truffle', '트러플머쉬룸와퍼', 'milkBurgerSweet', 'milk', 'burger king truffle mushroom whopper'],
    ['whopper-jr', '와퍼주니어', 'burgerSmall', 'absent', 'burger king whopper junior'],
    ['cheese-jr', '치즈와퍼주니어', 'addedCheeseSmall', 'milk', 'burger king cheese whopper junior'],
    ['bulgogi-jr', '불고기와퍼주니어', 'burger', 'absent', 'burger king bulgogi whopper junior'],
    ['chicken', '치킨버거', 'milkFriedBurger', 'milk', 'burger king chicken burger'],
    ['shrimp', '슈림프버거', 'milkFriedBurger', 'milk', 'burger king shrimp burger'],
    ['long-chicken', '롱치킨버거', 'friedBurger', 'absent', 'burger king long chicken burger'],
    ['nugget', '너겟킹', 'fried', 'absent', 'burger king chicken nuggets'],
    ['basak', '바삭킹', 'fried', 'absent', 'burger king crispy chicken wings'],
    ['onionring', '어니언링', 'onionRing', 'absent', 'burger king onion rings|양파링'],
    ['cheesefry', '치즈프라이', 'cheeseFries', 'milk', 'burger king cheese fries'],
    ['mozzball', '크리미모짜볼', 'cheeseSide', 'milk', 'burger king mozzarella balls'],
  ]],
  ['subway', '써브웨이', 'burger', ['서브웨이', '섭웨이'], [
    ['bmt', '이탈리안 비엠티', 'sub', 'maybe', 'subway italian bmt sandwich'],
    ['egg', '에그마요', 'sub', 'maybe', 'subway egg mayo sandwich'],
    ['roast-chicken', '로스트 치킨', 'sub', 'maybe', 'subway roasted chicken sandwich'],
    ['rotisserie', '로티세리 바비큐 치킨', 'sub', 'maybe', 'subway rotisserie chicken sandwich'],
    ['steak', '스테이크 & 치즈', 'subMilk', 'milk', 'subway steak cheese sandwich'],
    ['teriyaki', '치킨 데리야끼', 'sub', 'maybe', 'subway chicken teriyaki sandwich'],
    ['chicken-slice', '치킨 슬라이스', 'sub', 'maybe', 'subway chicken slice sandwich'],
    ['tuna', '참치', 'sub', 'maybe', 'subway tuna sandwich'],
    ['blt', '비엘티', 'sub', 'maybe', 'subway blt sandwich'],
    ['spicy-italian', '스파이시 이탈리안', 'sub', 'maybe', 'subway spicy italian sandwich'],
    ['shrimp', '쉬림프', 'sub', 'maybe', 'subway shrimp sandwich'],
    ['spicy-shrimp', '스파이시 쉬림프', 'subMilk', 'milk', 'subway spicy shrimp sandwich'],
    ['veggie', '베지', 'sub', 'maybe', 'subway veggie sandwich'],
    ['pulled-pork', '풀드포크 바비큐', 'sub', 'maybe', 'subway pulled pork sandwich'],
    ['cookie', '초코칩 쿠키', 'cookie', 'milk', 'subway chocolate chip cookie'],
  ]],
  ['ria', '롯데리아', 'burger', ['롯리'], [
    ['bulgogi', '리아 불고기', 'guessBurger', 'guess', 'lotteria bulgogi burger'],
    ['shrimp', '리아 새우', 'guessFriedBurger', 'guess', 'lotteria shrimp burger'],
    ['big-shrimp', '리아 두툼새우', 'guessFriedBurger', 'guess', 'lotteria thick shrimp burger'],
    ['mozzarella', '하와이안 모짜렐라버거', 'guessCheeseBurger', 'guess-milk', 'lotteria hawaiian mozzarella burger'],
    ['crispy', '통다리 크리스피치킨버거(파이어핫)', 'guessFriedBurger', 'guess', 'lotteria crispy chicken burger'],
    ['bibim', '전주 비빔라이스 버거', 'guessBurger', 'guess', 'lotteria bibim rice burger'],
  ]],
  ['kfc', 'KFC', 'burger', ['케이에프씨'], [
    ['zinger', '징거', 'guessFriedBurger', 'guess', 'kfc zinger burger'],
    ['tower', '징거타워', 'guessFriedBurger', 'guess', 'kfc zinger tower burger'],
    ['cheese', '치즈징거통다리', 'guessCheeseBurger', 'guess-milk', 'kfc cheese zinger burger'],
    ['twister', '트위스터', 'guessFriedBurger', 'guess', 'kfc twister wrap'],
  ]],
  ['moms', '맘스터치', 'burger', ['맘터'], [
    ['cyburger', '싸이버거', 'guessFriedBurger', 'guess', 'moms touch thigh burger'],
  ]],
  ['domino', '도미노피자', 'pizza', [], [
    ['potato', '포테이토', 'pizza', 'milk', 'dominos potato pizza'],
    ['pepperoni', '페퍼로니', 'pizza', 'milk', 'dominos pepperoni pizza'],
    ['cheese', '치즈', 'pizza', 'milk', 'dominos cheese pizza'],
    ['supreme', '슈퍼슈프림', 'pizza', 'milk', 'dominos super supreme pizza'],
    ['deluxe', '슈퍼디럭스', 'pizza', 'milk', 'dominos super deluxe pizza'],
    ['bacon', '베이컨체더치즈', 'pizza', 'milk', 'dominos bacon cheddar pizza'],
    ['sweetpotato', '우리 고구마', 'sweetPizza', 'milk', 'dominos sweet potato pizza'],
    ['shrimp', '블랙타이거 슈림프', 'pizza', 'milk', 'dominos black tiger shrimp pizza'],
    ['bulgogi', '리얼불고기', 'sweetPizza', 'milk', 'dominos bulgogi pizza'],
    ['quattro', '베스트 콰트로', 'pizza', 'milk', 'dominos best quattro pizza'],
    ['wing', '웨스턴 핫 윙', 'wing', 'absent', 'dominos hot wing'],
    ['carbonara', '베이컨 까르보나라 스파게티', 'creamPasta', 'milk', 'dominos bacon carbonara spaghetti'],
    ['tender', '더블 크런치 치킨텐더', 'milkTender', 'milk', 'dominos chicken tenders'],
  ]],
  ['hut', '피자헛', 'pizza', [], [
    ['supreme', '프리미엄 수퍼슈프림', 'pizza', 'guess-milk', 'pizza hut super supreme'],
    ['quattro', '프리미엄 콰트로 치즈 슈프림', 'pizza', 'guess-milk', 'pizza hut quattro cheese supreme'],
    ['potato', '골든 베이컨 포테이토', 'pizza', 'guess-milk', 'pizza hut golden bacon potato pizza'],
    ['melting', '멜팅치즈 포테이토', 'pizza', 'guess-milk', 'pizza hut melting cheese potato pizza'],
    ['hawaii', '알로하 하와이', 'sweetPizza', 'guess-milk', 'pizza hut hawaiian pizza|하와이안 피자'],
    ['veggie', '베지 러버', 'pizza', 'guess-milk', 'pizza hut veggie lover pizza'],
    ['mushroom', '트러플 머쉬룸', 'pizza', 'guess-milk', 'pizza hut truffle mushroom pizza'],
  ]],
];

const rows = BRANDS.flatMap(([prefix, brand, category, common, lines]) => lines.map(([id, name, kind, mark, aliases]) => {
  const { scores, notes } = KIND[kind] as Kind;
  const guess = mark === 'guess' || mark === 'guess-milk';
  const made: FranchiseMenu = {
    ...menu(`m-${prefix}-${id}`, brand, name, category, scores, mark === 'milk' || mark === 'guess-milk' ? 'contains' : 'unverified', notes),
    officialSourceNote: guess ? MENU_SOURCE : officialSource(brand, mark),
  };
  return { made, aliases: [...aliases.split('|'), ...common] };
}));

export const OFFICIAL_MENUS: readonly FranchiseMenu[] = rows.map((r) => r.made);
export const OFFICIAL_MENU_ALIASES: Readonly<Record<string, readonly string[]>> = Object.fromEntries(rows.map((r) => [r.made.id, r.aliases]));
