/**
 * 영문 검색어 별칭. "almond"처럼 영문으로 쳐도 내장 상품과 메뉴를 찾게 한다(shared/engine/search.ts의 matchByAlias).
 *
 * - 키는 seedData.ts의 상품·메뉴 ID다. ID가 바뀌거나 없어지면 tests/seedData.test.ts가 알려 준다.
 * - 값은 소문자 영문으로, 사람들이 실제로 칠 만한 말만 적는다. 띄어쓰기는 검색할 때 무시된다.
 * - 상품을 추가했다면 여기에도 한 줄 더한다. 없어도 한글 검색과 초성 검색은 된다.
 * - 서버(D1)에만 있는 상품은 영문으로 찾을 수 없다. 별칭이 기기에만 있기 때문이다.
 */

export const SEARCH_ALIASES: Readonly<Record<string, readonly string[]>> = {
  // 상품
  'p-shin-black': ['shin ramyun black', 'shin ramen black', 'nongshim'],
  'p-sarigomtang': ['sarigomtang', 'nongshim'],
  'p-maxim-mocha': ['maxim mocha gold', 'coffee mix'],
  'p-coolpis-peach': ['coolpis peach'],
  'p-ottogi-curry': ['ottogi curry'],
  'p-vienna': ['vienna sausage'],
  'p-consomme-popcorn': ['consomme popcorn'],
  'p-banana-milk': ['banana milk', 'binggrae'],
  'p-choco-emong': ['choco emong', 'chocolate milk'],
  'p-honey-butter': ['honey butter chip'],
  'p-cream-bread': ['cream bread'],
  'p-strawberry-milk': ['strawberry milk'],
  'p-buldak-carbo': ['buldak carbonara', 'carbo buldak', 'samyang'],
  'p-hirice': ['hayashi rice', 'hi rice', 'ottogi'],
  'p-cup-noodle': ['cup noodle', 'ottogi'],
  'p-americano': ['americano', 'black coffee'],
  'p-almond-breeze': ['almond breeze', 'almond milk'],
  'p-maeil-soy': ['maeil soy milk', 'soy milk'],
  'p-baked-egg': ['baked egg'],
  'p-chicken-sausage': ['chicken breast sausage', 'chicken sausage'],
  'p-tofu-noodle': ['tofu noodle', 'pulmuone'],
  'p-trevi': ['trevi lemon', 'sparkling water'],
  'p-almond': ['roasted almond', 'almond'],
  'p-dark-choco': ['dark chocolate'],
  // 메뉴
  'm-sb-dolce': ['starbucks dolce latte'],
  'm-sb-javachip': ['starbucks java chip frappuccino'],
  'm-sb-vcc': ['starbucks vanilla cream cold brew'],
  'm-sb-americano': ['starbucks americano'],
  'm-mega-cube': ['mega coffee cube latte'],
  'm-mega-vanilla': ['mega coffee vanilla latte'],
  'm-mega-sweetpotato': ['mega coffee sweet potato latte'],
  'm-mega-strawberry': ['mega coffee strawberry latte'],
  'm-compose-condensed': ['compose coffee condensed milk latte'],
  'm-compose-grain': ['compose coffee grain latte'],
  'm-compose-americano': ['compose coffee americano'],
  'm-gongcha-black': ['gongcha black milk tea', 'bubble tea'],
  'm-bbq-golden': ['bbq golden olive chicken'],
  'm-bhc-ppuring': ['bhc ppuringkle', 'bhc bburinkle'],
  'm-goobne-original': ['goobne original chicken'],
  'm-kyochon-honey': ['kyochon honey combo'],
  'm-yupdduk-original': ['yupdduk tteokbokki'],
  'm-yupdduk-rose': ['yupdduk rose tteokbokki'],
  'm-myungrang-hotdog': ['myungrang hot dog', 'corn dog'],
  'm-isaac-toast': ['isaac toast ham cheese'],
  'm-pb-salt': ['paris baguette salt bread'],
  'm-pb-cream-redbean': ['paris baguette cream red bean bread'],
  'm-pb-rye': ['paris baguette rye bread'],
  'm-tlj-redbean': ['tous les jours red bean bread'],
};
