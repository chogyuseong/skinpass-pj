/**
 * 영문 검색어 별칭. "almond"처럼 영문으로 쳐도 내장 상품과 메뉴를 찾게 한다(shared/engine/search.ts의 matchByAlias).
 *
 * - 키는 seedData.ts의 상품·메뉴 ID다. 모든 상품과 메뉴에 한 줄씩 있어야 한다. 빠지거나 ID가 틀리면 tests/client.test.tsx의 "영문 검색"이 알려 준다.
 * - 값은 소문자 영문으로, 사람들이 실제로 칠 만한 말만 적는다. 띄어쓰기는 검색할 때 무시된다.
 * - 상품을 추가했다면 여기에도 한 줄 더한다.
 * - 서버(D1)에만 있는 상품은 영문으로 찾을 수 없다. 별칭이 내장 상품에만 붙어 있기 때문이다.
 * - 서버의 검색(worker/routes/products.ts)도 이 별칭으로 내장 상품을 찾아, 그 상품의 최신 정보를 돌려준다.
 */

export const SEARCH_ALIASES: Readonly<Record<string, readonly string[]>> = {
  // 상품
  'p-shin-black': ['shin ramyun black', 'shin ramen black', 'nongshim'],
  'p-sarigomtang': ['sarigomtang', 'nongshim'],
  'p-maxim-mocha': ['maxim mocha gold', 'coffee mix'],
  'p-type-coolpis-peach': ['coolpis peach'],
  'p-type-ottogi-curry': ['ottogi curry'],
  'p-type-vienna': ['vienna sausage'],
  'p-consomme-popcorn': ['consomme popcorn'],
  'p-type-banana-milk': ['banana milk'],
  'p-choco-emong': ['choco emong', 'chocolate milk'],
  'p-honey-butter': ['honey butter chip'],
  'p-type-cream-bread': ['cream bread'],
  'p-type-strawberry-milk': ['strawberry milk'],
  'p-buldak-carbo': ['buldak carbonara', 'carbo buldak', 'samyang'],
  'p-type-hirice': ['hayashi rice', 'hi rice'],
  'p-cup-noodle': ['cup noodle', 'ottogi'],
  'p-americano': ['americano', 'black coffee'],
  'p-type-almond-breeze': ['almond milk', 'unsweetened almond'],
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
