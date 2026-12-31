/**
 * 브랜드와 상관없이 자주 먹는 음식(2026-12-31에 더함). 브랜드 자리에는 GENERAL_BRAND("일반 음식")를 적는다.
 *
 * - 식당마다 재료가 다르므로 우유 여부는 우유·치즈·크림이 주재료일 때만 contains, 나머지는 모두 unverified다. none은 쓰지 않는다.
 * - 점수는 추정이다. 눈금은 seedHelpers.ts의 MENU_SCALE만 쓴다. 총점이 25를 넘으면 함정, 주문 팁, 대신 고를 메뉴를 적는다(테스트).
 * - 같은 이름의 유형 예시 상품(typeExamples.ts)이 있으면 홈 검색에는 상품만 보인다(layout/AppShell.tsx).
 * - 한 줄에 이름, 종류, 검색어 별칭을 함께 적는다(searchAliases.ts가 합친다).
 */

import type { DairyStatus, FranchiseCategory, FranchiseMenu } from '../types/domain.ts';
import { GENERAL_BRAND, GENERAL_SOURCE, menu, type Notes, type Scores } from './seedHelpers.ts';

const CHECK = '(우유 성분은 매장에 확인)';
const RICE = `비빔밥${CHECK}`;

type Kind = { scores: Scores; status?: DairyStatus; notes?: Notes };
const KIND = {
  /** 밥이나 면이 주재료이고 단 소스가 없는 것 */
  carb: { scores: [0, 0, 20, 0] },
  /** 밥이나 당면이 함께 나오는 국물 */
  soupRice: { scores: [0, 0, 14, 0] },
  /** 탄수화물이 거의 없는 국물·구이·샐러드 */
  plain: { scores: [0, 0, 0, 0] },
  /** 간장·고추장 양념에 설탕이 들어간 고기 */
  sweetMeat: { scores: [0, 20, 0, 0] },
  sweetNoodle: { scores: [0, 20, 20, 0], notes: ['면에 설탕이 들어간 소스가 더해집니다.', '소스를 절반만 넣어 달라고 하세요. 소스의 우유 성분은 매장에 확인하세요.', `칼국수${CHECK}`] },
  sweetFried: { scores: [0, 28, 20, 10], notes: ['튀긴 고기에 설탕이 많은 소스가 더해집니다.', '소스를 따로 달라고 해 덜 찍어 드세요. 튀김옷의 우유 성분은 매장에 확인하세요.', `볶음밥${CHECK}`] },
  fried: { scores: [10, 0, 20, 10], notes: ['튀김옷이나 만두피의 우유 성분은 알려져 있지 않습니다.', '튀김옷의 우유 성분을 매장에 물어보세요.', RICE] },
  katsu: { scores: [10, 10, 20, 10], notes: ['빵가루와 소스에 우유 성분이 들어갈 수 있습니다.', '빵가루와 소스의 우유 성분을 매장에 물어보세요.', `메밀소바${CHECK}`] },
  cheeseKatsu: { scores: [22, 10, 20, 10], status: 'contains', notes: ['속에 치즈가 들어 있고, 빵가루와 소스에도 우유 성분이 들어갈 수 있습니다.', '치즈가 속에 들어 있어 뺄 수 없습니다. 다른 메뉴를 고르세요.', `메밀소바${CHECK}`] },
  /** 카레 루, 데미글라스, 버터를 쓰는 소스 */
  richSauce: { scores: [10, 10, 20, 0], notes: ['소스에 버터나 우유 성분이 들어갈 수 있습니다.', '소스에 버터나 우유가 들어가는지 매장에 물어보세요.', RICE] },
  tomatoPasta: { scores: [10, 10, 20, 0], notes: ['토마토소스에 버터나 치즈를 넣는 곳이 많습니다.', '치즈 가루를 빼고, 소스에 버터가 들어가는지 매장에 물어보세요.', `비빔밥${CHECK}`] },
  oilPasta: { scores: [10, 0, 20, 0], notes: ['마무리에 버터나 치즈를 넣는 곳이 있습니다.', '버터와 치즈를 넣지 않는지 매장에 물어보세요.', RICE] },
  creamPasta: { scores: [29, 0, 20, 0], status: 'contains', notes: ['소스의 주재료가 우유와 생크림입니다.', '소스의 우유는 뺄 수 없으므로 다른 파스타를 고르세요.', `토마토 파스타${CHECK}`] },
  cheeseRice: { scores: [13, 0, 20, 0], status: 'contains', notes: ['치즈나 사워크림이 들어갑니다.', '치즈를 빼 달라고 하고, 사워크림과 소스의 우유 성분도 확인하세요.', RICE] },
  caesar: { scores: [13, 0, 0, 0], status: 'contains', notes: ['치즈가 올라가고, 드레싱에도 치즈가 들어갑니다.', '치즈와 드레싱에 모두 우유가 들어 있으므로 다른 샐러드를 고르세요.', `닭가슴살 샐러드${CHECK}`] },
  butterMeat: { scores: [10, 0, 0, 0] },
  budae: { scores: [13, 0, 14, 10], status: 'contains', notes: ['슬라이스 치즈가 들어가고, 햄과 라면 사리에도 우유 성분이 있을 수 있습니다.', '치즈를 빼 달라고 하고, 햄과 라면 스프의 우유 성분도 확인하세요.', `김치찌개${CHECK}`] },
  ramyeon: { scores: [10, 0, 20, 10], notes: ['튀긴 면이고, 스프에 우유 성분이 들어갈 수 있습니다.', '봉지의 알레르기 표시에서 우유를 확인하세요.', `잔치국수${CHECK}`] },
  cheeseRamyeon: { scores: [13, 0, 20, 10], status: 'contains', notes: ['튀긴 면에 치즈가 올라가고, 스프에도 우유 성분이 들어갈 수 있습니다.', '치즈를 빼 달라고 하고, 스프의 우유 성분도 확인하세요.', `잔치국수${CHECK}`] },
  // ── 빵·디저트 ──
  butterBread: { scores: [13, 0, 20, 10], status: 'contains', notes: ['반죽에 버터가 많이 들어갑니다.', '버터는 뺄 수 없으므로 다른 빵을 고르세요.', `베이글${CHECK}`] },
  waffle: { scores: [22, 20, 20, 0], status: 'contains', notes: ['반죽에 우유와 버터가 들어가고, 크림과 시럽이 더해집니다.', '크림을 빼도 반죽의 우유는 남습니다. 다른 메뉴를 고르세요.', `베이글${CHECK}`] },
  sweetBake: { scores: [13, 28, 14, 0], status: 'contains', notes: ['버터가 들어가고 당이 많습니다.', '버터는 뺄 수 없으므로 다른 메뉴를 고르세요.', '아메리카노'] },
  cheesecake: { scores: [29, 28, 20, 0], status: 'contains', notes: ['크림치즈가 주재료이고 당이 많습니다.', '우유를 뺄 수 없으므로 다른 메뉴를 고르세요.', '아메리카노'] },
  bingsu: { scores: [29, 35, 0, 0], status: 'contains', notes: ['우유 얼음이나 연유를 쓰고 단 팥이 올라갑니다.', '물 얼음을 쓰는지 묻고 연유를 빼 달라고 하세요.', '무가당 티'] },
  candy: { scores: [0, 35, 0, 0], notes: ['과일에 설탕 시럽을 입혀 굳힌 것입니다.', '설탕 옷을 뺄 수 없으므로 과일을 그대로 드세요.', '무가당 티'] },
  sweetDough: { scores: [10, 28, 20, 10], notes: ['반죽에 우유나 마가린이 들어갈 수 있고, 속에 설탕이나 단 팥이 들어갑니다.', '반죽 가루의 우유 성분을 물어보세요.', '무가당 티'] },
  // ── 음료 ──
  smoothie: { scores: [10, 35, 0, 0], notes: ['과일 음료로 보여도 우유, 요거트, 단 시럽을 넣는 곳이 많습니다.', '우유나 요거트가 들어가는지 묻고 시럽을 줄여 달라고 하세요.', '무가당 티'] },
  sweetDrink: { scores: [0, 28, 0, 0], notes: ['과일청이나 시럽의 당이 많습니다.', '청이나 시럽을 절반만 넣어 달라고 하세요. 시럽의 원재료는 매장에 확인하세요.', '무가당 티'] },
  bubbleTea: { scores: [29, 35, 20, 0], status: 'contains', notes: ['우유에 흑당 시럽과 전분으로 만든 펄이 들어갑니다.', '밀크 없이 차만 주문할 수 있는지 묻고 당도를 낮추세요.', '블랙티 당도 0%'] },
  hotChocolate: { scores: [22, 28, 0, 0], status: 'contains', notes: ['우유에 단 초콜릿 가루가 들어갑니다.', '우유를 바꿀 수 있는지 묻고, 가루의 우유 성분도 확인하세요.', '무가당 티'] },
} satisfies Record<string, Kind>;

type Line = [id: string, name: string, kind: keyof typeof KIND, aliases: string];
const GROUPS: [category: FranchiseCategory, lines: Line[]][] = [
  ['meal', [
    // 한식
    ['bibimbap', '비빔밥', 'carb', 'bibimbap'], ['dolsot-bibimbap', '돌솥비빔밥', 'carb', 'stone pot bibimbap'],
    ['kimchi-stew', '김치찌개', 'plain', 'kimchi stew jjigae|김치찌게'], ['doenjang-stew', '된장찌개', 'plain', 'doenjang soybean paste stew|된장찌게'],
    ['sundubu', '순두부찌개', 'plain', 'soft tofu stew|순두부찌게'], ['budae', '부대찌개', 'budae', 'army stew|부대찌게'],
    ['pork-gukbap', '돼지국밥', 'soupRice', 'pork rice soup'], ['sundae-gukbap', '순대국밥', 'soupRice', 'sundae rice soup|순댓국'],
    ['seolleongtang', '설렁탕', 'soupRice', 'seolleongtang ox bone soup'], ['galbitang', '갈비탕', 'soupRice', 'galbitang short rib soup'],
    ['samgyetang', '삼계탕', 'soupRice', 'samgyetang ginseng chicken soup'], ['gamjatang', '감자탕', 'plain', 'gamjatang pork bone stew'],
    ['yukgaejang', '육개장', 'soupRice', 'yukgaejang spicy beef soup'], ['haejangguk', '뼈해장국', 'soupRice', 'haejangguk hangover soup'],
    ['tteokguk', '떡국', 'carb', 'tteokguk rice cake soup'], ['jeyuk', '제육볶음', 'sweetMeat', 'jeyuk spicy pork'],
    ['bulgogi', '불고기', 'sweetMeat', 'bulgogi'], ['samgyeopsal', '삼겹살', 'plain', 'samgyeopsal pork belly'],
    ['pork-galbi', '돼지갈비', 'sweetMeat', 'pork ribs galbi'], ['dakgalbi', '닭갈비', 'sweetMeat', 'dakgalbi spicy chicken'],
    ['jokbal', '족발', 'sweetMeat', 'jokbal pig feet'], ['bossam', '보쌈', 'plain', 'bossam boiled pork'],
    ['kimchi-rice', '김치볶음밥', 'carb', 'kimchi fried rice'], ['japchae', '잡채', 'soupRice', 'japchae glass noodles'],
    ['pajeon', '해물파전', 'carb', 'pajeon seafood pancake'], ['mackerel', '고등어구이', 'plain', 'grilled mackerel'],
    ['mul-naengmyeon', '물냉면', 'carb', 'naengmyeon cold noodles'], ['bibim-naengmyeon', '비빔냉면', 'sweetNoodle', 'bibim naengmyeon spicy cold noodles'],
    ['kalguksu', '칼국수', 'carb', 'kalguksu knife cut noodles'], ['janchi', '잔치국수', 'carb', 'janchi guksu noodle soup'],
    ['jjimdak', '찜닭', 'sweetMeat', 'jjimdak braised chicken'], ['gopchang', '곱창구이', 'plain', 'grilled gopchang tripe'], ['shabu', '샤브샤브', 'plain', 'shabu shabu hot pot'],
    // 중식·아시아 음식
    ['jajang', '짜장면', 'sweetNoodle', 'jajangmyeon black bean noodles|자장면'], ['jjamppong', '짬뽕', 'carb', 'jjamppong spicy seafood noodles'],
    ['tangsuyuk', '탕수육', 'sweetFried', 'tangsuyuk sweet and sour pork'], ['fried-rice', '볶음밥', 'carb', 'fried rice'],
    ['mapo', '마파두부', 'plain', 'mapo tofu'], ['malatang', '마라탕', 'soupRice', 'malatang'],
    ['malaxiangguo', '마라샹궈', 'soupRice', 'mala xiang guo'], ['guobaorou', '꿔바로우', 'sweetFried', 'guo bao rou'],
    ['lamb-skewer', '양꼬치', 'plain', 'lamb skewers'], ['pho', '쌀국수', 'carb', 'pho rice noodles'],
    // 일식
    ['tonkatsu', '돈가스', 'katsu', 'tonkatsu pork cutlet|돈까스'], ['cheese-katsu', '치즈돈가스', 'cheeseKatsu', 'cheese tonkatsu|치즈돈까스'],
    ['sushi', '초밥', 'carb', 'sushi|스시'], ['udon', '우동', 'carb', 'udon'], ['soba', '메밀소바', 'carb', 'soba buckwheat noodles'],
    ['ramen', '라멘', 'carb', 'japanese ramen'], ['salmon-bowl', '연어덮밥', 'carb', 'salmon rice bowl'],
    ['curry', '카레라이스', 'richSauce', 'curry rice'], ['omurice', '오므라이스', 'richSauce', 'omurice omelette rice'],
    // 양식·샐러드
    ['tomato-pasta', '토마토 파스타', 'tomatoPasta', 'tomato pasta spaghetti|스파게티'], ['cream-pasta', '크림 파스타', 'creamPasta', 'cream pasta carbonara|까르보나라'],
    ['rose-pasta', '로제 파스타', 'creamPasta', 'rose pasta'], ['aglio', '알리오 올리오', 'oilPasta', 'aglio e olio pasta|오일 파스타'],
    ['steak', '스테이크', 'butterMeat', 'beef steak'], ['hamburg', '함박스테이크', 'richSauce', 'hamburg steak|햄버그스테이크'],
    ['chicken-salad', '닭가슴살 샐러드', 'plain', 'chicken breast salad'], ['caesar', '시저 샐러드', 'caesar', 'caesar salad'],
    ['poke', '포케', 'carb', 'poke bowl'], ['burrito', '부리토', 'cheeseRice', 'burrito|브리또'],
  ]],
  ['bunsik', [
    ['ramyeon', '라면', 'ramyeon', 'ramyeon instant noodles'], ['cheese-ramyeon', '치즈라면', 'cheeseRamyeon', 'cheese ramyeon'],
    ['twigim', '모둠튀김', 'fried', 'twigim tempura|야채튀김'], ['mandu', '군만두', 'fried', 'fried dumplings mandu'],
    ['eomuk', '어묵탕', 'soupRice', 'fish cake soup|오뎅'], ['cupbap', '컵밥', 'carb', 'cup rice'],
  ]],
  ['bakery', [
    ['croissant', '크루아상', 'butterBread', 'croissant|크로와상'], ['croffle', '크로플', 'waffle', 'croffle'],
    ['waffle', '와플', 'waffle', 'waffle'], ['macaron', '마카롱', 'sweetBake', 'macaron'],
    ['cookie', '초코칩 쿠키', 'sweetBake', 'chocolate chip cookie'], ['cheesecake', '치즈케이크', 'cheesecake', 'cheesecake'],
    ['bingsu', '팥빙수', 'bingsu', 'patbingsu shaved ice'], ['tanghulu', '탕후루', 'candy', 'tanghulu candied fruit'],
    ['hotteok', '호떡', 'sweetDough', 'hotteok sweet pancake'], ['bungeoppang', '붕어빵', 'sweetDough', 'bungeoppang fish shaped bread'],
    ['bagel', '베이글', 'carb', 'bagel'],
  ]],
  ['cafe', [
    ['strawberry-smoothie', '딸기 스무디', 'smoothie', 'strawberry smoothie'], ['grapefruit-ade', '자몽에이드', 'sweetDrink', 'grapefruit ade'],
    ['peach-tea', '복숭아 아이스티', 'sweetDrink', 'peach iced tea'], ['bubble-tea', '흑당 버블티', 'bubbleTea', 'brown sugar bubble tea milk tea'],
    ['fruit-juice', '생과일주스', 'sweetDrink', 'fresh fruit juice'], ['hot-chocolate', '핫초코', 'hotChocolate', 'hot chocolate cocoa|코코아'],
  ]],
];

const rows = GROUPS.flatMap(([category, lines]) => lines.map(([id, name, kind, aliases]) => {
  const { scores, status = 'unverified', notes } = KIND[kind] as Kind;
  return { made: { ...menu(`m-any-${id}`, GENERAL_BRAND, name, category, scores, status, notes), officialSourceNote: GENERAL_SOURCE }, aliases: aliases.split('|') };
}));

export const GENERAL_MENUS: readonly FranchiseMenu[] = rows.map((r) => r.made);
export const GENERAL_MENU_ALIASES: Readonly<Record<string, readonly string[]>> = Object.fromEntries(rows.map((r) => [r.made.id, r.aliases]));
