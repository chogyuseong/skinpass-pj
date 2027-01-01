/**
 * 카페·외식 메뉴의 "대신 고를 메뉴"(2027-01-01, QA-24). 메뉴 ID → 대신 고를 메뉴 ID.
 *
 * 전에는 메뉴 종류마다 글로 적어 도미노 피자에 "치즈 없는 버거", 맥도날드 아이스크림에 "아메리카노"처럼 그 매장에 없는 메뉴를 권했다.
 * 지금은 ID로 이어서 실제로 있는 내장 메뉴만 권한다. 규칙(tests/menuSwaps.test.ts가 모든 메뉴를 검사한다):
 * - 같은 브랜드의 메뉴만. 브랜드 없는 일반 음식은 일반 음식끼리.
 * - 우유가 든 것으로 알려진 메뉴(contains)는 권하지 않는다. 우유가 확인되지 않은 메뉴면 이름 뒤에 "(우유 성분은 매장에 확인)"을 붙인다.
 * - 디저트·빵·아이스크림 대신 음료를 권하지 않는다. 음료 대신 음료는 괜찮다.
 * - 총점이 더 낮은 메뉴만 권한다.
 * - 마땅한 것이 없으면 적지 않는다. 유제품이 든 메뉴에는 화면이 "같은 매장에서 바꿀 메뉴를 찾지 못했습니다"라고 보인다(client/lib/dairyFreeOrder.ts).
 * 메뉴를 더하거나 이름을 바꾸면 여기서 이어지는지 확인한다. 바꾼 뒤에는 npm run seed:generate로 db/seed.sql도 고친다.
 */

import type { FranchiseMenu } from '../types/domain.ts';

export const CHECK_MILK = '(우유 성분은 매장에 확인)';

const to = (target: string, ...ids: string[]) => ids.map((id) => [id, target] as const);

export const MENU_SWAPS: Readonly<Record<string, string>> = Object.fromEntries([
  // ── 카페: 같은 매장의 아메리카노·콜드 브루·룽고 ──
  ...to('m-sb-americano', 'm-sb-dolce', 'm-sb-latte', 'm-sb-cappuccino', 'm-sb-caramel', 'm-sb-mocha', 'm-sb-matcha', 'm-sb-white-mocha', 'm-sb-dolce-coldbrew', 'm-sb-grapefruit-tea', 'm-sb-yuja-tea'),
  ...to('m-sb-coldbrew', 'm-sb-javachip', 'm-sb-vcc'),
  ...to('m-mega-americano', 'm-mega-cube', 'm-mega-vanilla', 'm-mega-sweetpotato', 'm-mega-strawberry', 'm-mega-latte', 'm-mega-greentea', 'm-mega-choco'),
  ...to('m-compose-americano', 'm-compose-condensed', 'm-compose-grain', 'm-compose-latte', 'm-compose-cappuccino', 'm-compose-vanilla', 'm-compose-greentea'),
  ...to('m-twosome-americano', 'm-twosome-latte', 'm-twosome-cappuccino'),
  ...to('m-ediya-americano', 'm-ediya-latte', 'm-ediya-cappuccino', 'm-ediya-vanilla', 'm-ediya-mocha', 'm-ediya-toffeenut'),
  ...to('m-hollys-americano', 'm-hollys-latte', 'm-hollys-mocha', 'm-hollys-vanilla-delight'),
  ...to('m-paulbassett-lungo', 'm-paulbassett-latte'),
  ...to('m-coffeebean-americano', 'm-coffeebean-latte', 'm-coffeebean-cappuccino'),
  // ── 치킨: 같은 매장의 구운 치킨이나 소스·시즈닝 없는 치킨 ──
  ...to('m-bbq-jamaica', 'm-bbq-golden', 'm-bbq-drumstick'),
  ...to('m-bhc-fried', 'm-bhc-ppuring', 'm-bhc-macho', 'm-bhc-goldking'),
  ...to('m-goobne-original', 'm-goobne-gochu'),
  ...to('m-nene-oriental', 'm-nene-snowing'),
  ...to('m-pelicana-fried', 'm-pelicana-yangnyeom'),
  // ── 분식 ──
  ...to('m-yupdduk-jumeok', 'm-yupdduk-original', 'm-yupdduk-rose'),
  ...to('m-sinjeon-tteokbokki', 'm-sinjeon-cheese'),
  ...to('m-jaws-sundae', 'm-jaws-tteokbokki'),
  ...to('m-kimgane-kimbap', 'm-kimgane-cheese', 'm-kimgane-rabokki', 'm-kimgane-jjolmyeon'),
  // ── 베이커리 ──
  ...to('m-pb-rye', 'm-pb-salt', 'm-pb-cream-redbean'),
  ...to('m-dunkin-glazed', 'm-dunkin-boston', 'm-dunkin-bavarian'),
  // ── 버거·샌드위치: 치즈나 우유 표시가 없는 같은 매장의 버거, 사이드는 사이드 ──
  ...to('m-mcd-hamburger', 'm-mcd-bigmac', 'm-mcd-1955', 'm-mcd-quarter', 'm-mcd-double-quarter', 'm-mcd-btd', 'm-mcd-cheeseburger', 'm-mcd-double-cheeseburger'),
  ...to('m-mcd-bulgogi', 'm-mcd-double-bulgogi'),
  ...to('m-mcd-mcchicken', 'm-mcd-mcchicken-mozz', 'm-mcd-shushu', 'm-mcd-shubi', 'm-mcd-crispy-deluxe', 'm-mcd-crispy-classic'),
  ...to('m-mcd-fries', 'm-mcd-cheesestick'),
  ...to('m-mcd-applepie', 'm-mcd-mcflurry', 'm-mcd-cone', 'm-mcd-sundae', 'm-mcd-shake'),
  ...to('m-bk-whopper', 'm-bk-cheese-whopper', 'm-bk-shrimp-whopper', 'm-bk-bacon-whopper', 'm-bk-quattro', 'm-bk-monster', 'm-bk-truffle'),
  ...to('m-bk-whopper-jr', 'm-bk-cheese-jr'),
  ...to('m-bk-long-chicken', 'm-bk-chicken', 'm-bk-shrimp'),
  ...to('m-bk-onionring', 'm-bk-mozzball'),
  ...to('m-subway-roast-chicken', 'm-subway-steak'),
  ...to('m-subway-shrimp', 'm-subway-spicy-shrimp'),
  ...to('m-ria-bulgogi', 'm-ria-mozzarella'),
  ...to('m-kfc-zinger', 'm-kfc-cheese'),
  // ── 피자: 피자 대신 고를 메뉴는 없다. 치킨텐더만 같은 매장의 윙으로 ──
  ...to('m-domino-wing', 'm-domino-tender'),
  // ── 일반 음식 ──
  ...to('m-any-kimchi-stew', 'm-any-budae'),
  ...to('m-any-kalguksu', 'm-any-bibim-naengmyeon', 'm-any-jajang'),
  ...to('m-any-fried-rice', 'm-any-tangsuyuk', 'm-any-guobaorou'),
  ...to('m-any-soba', 'm-any-tonkatsu', 'm-any-cheese-katsu'),
  ...to('m-any-bibimbap', 'm-any-curry', 'm-any-omurice', 'm-any-tomato-pasta', 'm-any-aglio', 'm-any-hamburg', 'm-any-burrito', 'm-any-twigim', 'm-any-mandu'),
  ...to('m-any-tomato-pasta', 'm-any-cream-pasta', 'm-any-rose-pasta'),
  ...to('m-any-chicken-salad', 'm-any-caesar'),
  ...to('m-any-janchi', 'm-any-ramyeon', 'm-any-cheese-ramyeon'),
  ...to('m-any-bagel', 'm-any-croissant', 'm-any-croffle', 'm-any-waffle'),
  ...to('m-any-fruit-juice', 'm-any-strawberry-smoothie'),
  ...to('m-any-peach-tea', 'm-any-bubble-tea'),
]);

/** 대신 고를 메뉴의 화면 글. 우유가 없다고 알려진 메뉴(none)가 아니면 매장에 확인하라는 말을 붙인다. */
export const swapText = (target: FranchiseMenu) => (target.dairyStatus === 'none' ? target.menuName : `${target.menuName}${CHECK_MILK}`);

/** 메뉴 목록에 대신 고를 메뉴를 채운다. 없는 ID를 가리키면 시드를 만들 때 바로 멈춘다. */
export function withSwaps(menus: readonly FranchiseMenu[]): FranchiseMenu[] {
  const byId = new Map(menus.map((m) => [m.id, m]));
  for (const [id, target] of Object.entries(MENU_SWAPS)) {
    if (!byId.has(id) || !byId.has(target)) throw new Error(`menuSwaps: 없는 메뉴 ${byId.has(id) ? target : id}`);
  }
  return menus.map((m) => {
    const target = MENU_SWAPS[m.id];
    return target ? { ...m, cleanSwapMenu: swapText(byId.get(target)!) } : m;
  });
}
