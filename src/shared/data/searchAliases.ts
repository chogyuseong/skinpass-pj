/**
 * 검색어 별칭. "almond"처럼 영문으로 치거나 "스벅", "바나나우유"처럼 줄임말·일상 이름으로 쳐도 내장 상품과 메뉴를 찾게 한다(shared/engine/search.ts의 matchByAlias).
 *
 * - 키는 seedData.ts의 상품·메뉴 ID다. 모든 상품과 메뉴에 한 줄씩 있어야 한다. 빠지거나 ID가 틀리면 tests/client.test.tsx의 "영문 검색"이 알려 준다.
 * - 값은 소문자 영문이나 한글로, 사람들이 실제로 칠 만한 말만 적는다. 띄어쓰기는 검색할 때 무시된다.
 *   영문을 소문자로 적는 이유: 검색어를 소문자로 바꿔 비교하므로 대문자가 섞인 별칭은 걸리지 않는다.
 * - 한글 별칭은 이름에 이미 있는 말(뿌링클, 굽네 등)은 넣지 않는다. 이름 검색으로 이미 찾힌다.
 * - "우유"로 찾히는 별칭(바나나우유 등)은 우유가 주재료인 상품에만 붙인다. 별칭은 부분 일치라서 "아몬드우유"를 넣으면
 *   "우유" 검색에 우유가 없는 음료가 섞여, 우유 제품으로 오해되거나 반대로 안전한 우유로 읽힐 수 있다.
 * - 상품을 추가했다면 여기에도 한 줄 더한다. typeExamples.ts와 menus.ts의 항목은 moreAliases.ts에 적는다.
 * - 서버(D1)에만 있는 상품은 별칭으로 찾을 수 없다. 별칭이 내장 상품에만 붙어 있기 때문이다.
 * - 서버의 검색(worker/routes/products.ts)도 이 별칭으로 내장 상품을 찾아, 그 상품의 최신 정보를 돌려준다.
 */

import { MORE_MENU_ALIASES, TYPE_EXAMPLE_ALIASES } from './moreAliases.ts';
import { GENERAL_MENU_ALIASES } from './generalMenus.ts';
import { OFFICIAL_MENU_ALIASES } from './officialMenus.ts';
import { OFF_ALIASES } from './offProducts.ts';

export const SEARCH_ALIASES: Readonly<Record<string, readonly string[]>> = {
  // 상품
  'p-shin-black': ['shin ramyun black', 'shin ramen black', 'nongshim'],
  'p-sarigomtang': ['sarigomtang', 'nongshim'],
  'p-maxim-mocha': ['maxim mocha gold', 'coffee mix', '믹스커피'],
  'p-type-coolpis-peach': ['coolpis peach'],
  'p-type-ottogi-curry': ['ottogi curry'],
  'p-type-vienna': ['vienna sausage'],
  'p-consomme-popcorn': ['consomme popcorn'],
  'p-type-banana-milk': ['banana milk', '바나나우유'],
  'p-choco-emong': ['choco emong', 'chocolate milk', '초코우유'],
  'p-honey-butter': ['honey butter chip'],
  'p-type-cream-bread': ['cream bread'],
  'p-type-strawberry-milk': ['strawberry milk', '딸기우유'],
  'p-buldak-carbo': ['buldak carbonara', 'carbo buldak', 'samyang'],
  'p-type-hirice': ['hayashi rice', 'hi rice'],
  'p-cup-noodle': ['cup noodle', 'ottogi'],
  'p-americano': ['americano', 'black coffee', '블랙커피'],
  'p-type-almond-breeze': ['almond milk', 'unsweetened almond'],
  'p-maeil-soy': ['maeil soy milk', 'soy milk'],
  'p-baked-egg': ['baked egg'],
  'p-chicken-sausage': ['chicken breast sausage', 'chicken sausage'],
  'p-tofu-noodle': ['tofu noodle', 'pulmuone'],
  'p-trevi': ['trevi lemon', 'sparkling water', '탄산수'],
  'p-almond': ['roasted almond', 'almond'],
  'p-dark-choco': ['dark chocolate', '다크초콜렛'],
  // 메뉴
  'm-sb-dolce': ['starbucks dolce latte', '스벅'],
  'm-sb-javachip': ['starbucks java chip frappuccino', '스벅'],
  'm-sb-vcc': ['starbucks vanilla cream cold brew', '스벅'],
  'm-sb-americano': ['starbucks americano', '스벅'],
  'm-mega-cube': ['mega coffee cube latte', '메가커피'],
  'm-mega-vanilla': ['mega coffee vanilla latte', '메가커피'],
  'm-mega-sweetpotato': ['mega coffee sweet potato latte', '메가커피'],
  'm-mega-strawberry': ['mega coffee strawberry latte', '메가커피'],
  'm-compose-condensed': ['compose coffee condensed milk latte'],
  'm-compose-grain': ['compose coffee grain latte'],
  'm-compose-americano': ['compose coffee americano'],
  'm-gongcha-black': ['gongcha black milk tea', 'bubble tea', '버블티'],
  'm-bbq-golden': ['bbq golden olive chicken', '비비큐', '황올'],
  'm-bhc-ppuring': ['bhc ppuringkle', 'bhc bburinkle'],
  'm-goobne-original': ['goobne original chicken'],
  'm-kyochon-honey': ['kyochon honey combo'],
  'm-yupdduk-original': ['yupdduk tteokbokki', '엽떡'],
  'm-yupdduk-rose': ['yupdduk rose tteokbokki', '엽떡'],
  'm-myungrang-hotdog': ['myungrang hot dog', 'corn dog'],
  'm-isaac-toast': ['isaac toast ham cheese'],
  'm-pb-salt': ['paris baguette salt bread', '파바'],
  'm-pb-cream-redbean': ['paris baguette cream red bean bread', '파바'],
  'm-pb-rye': ['paris baguette rye bread', '파바'],
  'm-tlj-redbean': ['tous les jours red bean bread', '뚜쥬', '뚜레주르'],
  // 유형 예시와 더한 메뉴(moreAliases.ts)
  ...TYPE_EXAMPLE_ALIASES,
  ...MORE_MENU_ALIASES,
  ...OFFICIAL_MENU_ALIASES,
  ...GENERAL_MENU_ALIASES,
  // 실제 상품(offProducts.ts)
  ...OFF_ALIASES,
};
