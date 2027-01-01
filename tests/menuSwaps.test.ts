// 카페·외식 메뉴의 "대신 고를 메뉴"는 같은 매장에서 실제로 고를 수 있는 메뉴만 권한다(2027-01-01, QA-24).
// 함께 볼 코드: src/shared/data/menuSwaps.ts, src/client/lib/dairyFreeOrder.ts
import { describe, expect, it } from 'vitest';
import { dairyFreeOrder, NO_GENERAL_SWAP, NO_SWAP } from '../src/client/lib/dairyFreeOrder.ts';
import { foodKind } from '../src/client/lib/foodKind.ts';
import { CHECK_MILK, MENU_SWAPS, withSwaps } from '../src/shared/data/menuSwaps.ts';
import { FRANCHISE_MENUS } from '../src/shared/data/seedData.ts';
import { GENERAL_BRAND } from '../src/shared/data/seedHelpers.ts';
import type { FranchiseMenu } from '../src/shared/types/domain.ts';

const DRINKS = new Set(['coffee', 'tea', 'drink']);
const isDrink = (m: FranchiseMenu) => DRINKS.has(foodKind({ name: m.menuName, category: m.category, brand: m.brandName }));
/** 화면 글(cleanSwapMenu)이 가리키는 같은 브랜드의 메뉴 */
const targetOf = (m: FranchiseMenu) => {
  const name = m.cleanSwapMenu!.endsWith(CHECK_MILK) ? m.cleanSwapMenu!.slice(0, -CHECK_MILK.length) : m.cleanSwapMenu!;
  return FRANCHISE_MENUS.find((x) => x.brandName === m.brandName && x.menuName === name);
};

describe('대신 고를 메뉴(모든 내장 메뉴)', () => {
  const withSwap = FRANCHISE_MENUS.filter((m) => m.cleanSwapMenu !== null);
  it('같은 브랜드(일반 음식은 일반 음식)의 내장 메뉴 이름과 이어진다', () => {
    expect(withSwap.length).toBeGreaterThan(100);
    for (const m of withSwap) expect([m.id, m.cleanSwapMenu, targetOf(m)?.id ?? null]).toEqual([m.id, m.cleanSwapMenu, MENU_SWAPS[m.id]]);
  });
  it('우유가 든 메뉴를 권하지 않고, 우유가 확인되지 않은 메뉴에는 매장에 확인하라는 말을 붙인다', () => {
    for (const m of withSwap) {
      const target = targetOf(m)!;
      expect([m.id, target.dairyStatus === 'contains']).toEqual([m.id, false]);
      expect([m.id, m.cleanSwapMenu!.endsWith(CHECK_MILK)]).toEqual([m.id, target.dairyStatus !== 'none']);
    }
  });
  it('디저트·빵·아이스크림 대신 음료를 권하지 않는다. 자기 자신을 권하지 않고, 총점이 더 낮은 메뉴만 권한다', () => {
    for (const m of withSwap) {
      const target = targetOf(m)!;
      if (isDrink(target)) expect([m.id, isDrink(m)]).toEqual([m.id, true]);
      expect([m.id, target.id !== m.id, target.totalScore < m.totalScore]).toEqual([m.id, true, true]);
    }
  });
  it('맥도날드 아이스크림, 도미노피자, 맥머핀에는 그 매장에 없는 메뉴(아메리카노, 치즈 없는 버거)를 권하지 않는다', () => {
    const swap = (brand: string, name: string) => FRANCHISE_MENUS.find((m) => m.brandName === brand && m.menuName === name)!.cleanSwapMenu;
    expect([swap('맥도날드', '아이스크림콘'), swap('맥도날드', '바닐라 쉐이크'), swap('도미노피자', '포테이토'), swap('도미노피자', '베이컨 까르보나라 스파게티'), swap('맥도날드', '에그 맥머핀'), swap('배스킨라빈스', '엄마는 외계인')])
      .toEqual([`애플 파이${CHECK_MILK}`, `애플 파이${CHECK_MILK}`, null, null, null, null]);
    for (const m of FRANCHISE_MENUS) expect([m.id, /치즈 없는 버거|무가당 티|블랙티 당도|통밀 랩|오븐에 구운 치킨/.test(m.cleanSwapMenu ?? '')]).toEqual([m.id, false]);
  });
  it('없는 메뉴 ID를 가리키면 시드를 만들 때 멈춘다', () => {
    expect(() => withSwaps(FRANCHISE_MENUS.filter((m) => m.id !== 'm-sb-americano'))).toThrow(/m-sb-americano/);
  });
});

describe('바꿀 메뉴를 찾지 못한 메뉴', () => {
  const none = FRANCHISE_MENUS.filter((m) => m.dairyStatus === 'contains' && m.cleanSwapMenu === null);
  it('유제품이 든 메뉴는 억지로 권하지 않고 찾지 못했다고 말한다. 일반 음식에는 매장이라는 말을 쓰지 않는다', () => {
    expect(none.length).toBeGreaterThan(0);
    for (const m of none) {
      const expected = m.brandName === GENERAL_BRAND ? NO_GENERAL_SWAP : NO_SWAP;
      expect([m.id, dairyFreeOrder(m, true)]).toEqual([m.id, { kind: 'none', text: expected }]);
    }
    expect(NO_GENERAL_SWAP).not.toContain('매장');
  });
});
