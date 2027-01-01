// 유제품이 든 메뉴의 "우유 없이 고르는 법"(2026-12-28 유제품 쉬기 8주). 주문 팁이 우유를 실제로 빼거나 바꾸는 말일 때만 "우유 없이 주문"이다.
// 대신 고를 메뉴가 없으면 "같은 매장에서 바꿀 메뉴를 찾지 못했습니다"(none)다(2027-01-01, QA-24. 같은 매장의 메뉴만 권한다: tests/menuSwaps.test.ts).
// 함께 볼 코드: src/client/lib/dairyFreeOrder.ts, src/client/components/dining/DiningExplorer.tsx
import { describe, expect, it } from 'vitest';
import { dairyFreeOrder, NO_SWAP } from '../src/client/lib/dairyFreeOrder.ts';
import { FRANCHISE_MENUS } from '../src/shared/data/seedData.ts';

const menu = (brand: string, name: string) => FRANCHISE_MENUS.find((m) => m.brandName === brand && m.menuName === name)!;

describe('dairyFreeOrder', () => {
  it('내장 메뉴 중 유제품이 든 139개를 주문 45개, 대신 고르기 48개, 바꿀 메뉴 없음 46개로 나눈다', () => {
    const results = FRANCHISE_MENUS.filter((m) => m.dairyStatus === 'contains').map((m) => dairyFreeOrder(m, false));
    expect(results).toHaveLength(139);
    expect(results.filter((r) => r?.kind === 'order')).toHaveLength(45);
    expect(results.filter((r) => r?.kind === 'swap')).toHaveLength(48);
    expect(results.filter((r) => r?.kind === 'none')).toHaveLength(46);
  });

  it('스타벅스 카페 라떼는 팁 그대로 우유 없이 주문', () => {
    const m = menu('스타벅스', '카페 라떼');
    expect(dairyFreeOrder(m, false)).toEqual({ kind: 'order', text: m.safeCustomTip });
  });
  // 배스킨라빈스에는 우유가 든 것으로 알려지지 않은 내장 메뉴가 없다. 전에는 매장에 없는 아메리카노를 권했다(QA-24).
  it('배스킨라빈스 엄마는 외계인은 같은 매장에서 바꿀 메뉴를 찾지 못했다고 말한다', () =>
    expect(dairyFreeOrder(menu('배스킨라빈스', '엄마는 외계인'), false)).toEqual({ kind: 'none', text: NO_SWAP }));
  it('메가MGC커피 고구마라떼는 대신 고르기(오트 변경만 믿지 말라는 팁은 주문법이 아니다)', () =>
    expect(dairyFreeOrder(menu('메가MGC커피', '고구마라떼'), false)).toMatchObject({ kind: 'swap' }));
  it('"치즈와 소스를 빼더라도"는 우유를 빼는 말이 아니다', () => {
    const toast = FRANCHISE_MENUS.find((m) => m.safeCustomTip?.includes('치즈와 소스를 빼더라도'))!;
    // 이삭토스트에는 바꿀 내장 메뉴가 없어 "바꿀 메뉴 없음"(none)이다. 주문법(order)이 아니면 된다.
    expect(dairyFreeOrder(toast, false)?.kind).toBe('none');
  });
  it('유제품이 든 메뉴가 아니면 null', () => {
    expect(dairyFreeOrder(menu('스타벅스', '아메리카노'), false)).toBeNull();
    for (const m of FRANCHISE_MENUS.filter((x) => x.dairyStatus !== 'contains')) expect([m.id, dairyFreeOrder(m, false)]).toEqual([m.id, null]);
  });
  it('유제품 완전 차단 모드에서는 139개 모두 대신 고르기이거나 바꿀 메뉴 없음이다(같은 기구로 우유가 섞일 수 있어 우유 없이 주문을 권하지 않는다)', () => {
    const results = FRANCHISE_MENUS.filter((m) => m.dairyStatus === 'contains').map((m) => ({ m, r: dairyFreeOrder(m, true) }));
    expect(results).toHaveLength(139);
    for (const { m, r } of results) expect([m.id, r]).toEqual([m.id, m.cleanSwapMenu ? { kind: 'swap', text: m.cleanSwapMenu } : { kind: 'none', text: expect.stringContaining('찾지 못했습니다') }]);
    expect(dairyFreeOrder(menu('스타벅스', '아메리카노'), true)).toBeNull();
  });
  it('모르는 팁은 대신 고르기로 떨어진다', () => {
    const m = { ...menu('스타벅스', '카페 라떼'), safeCustomTip: '맛있게 드세요.' };
    expect(dairyFreeOrder(m, false)).toEqual({ kind: 'swap', text: '아메리카노' });
  });
  it('주문법의 글에 양을 줄이라는 말(절반만, 작은 크기, 나눠)이 없다. 시럽을 절반으로 줄이라는 말은 괜찮다', () => {
    for (const m of FRANCHISE_MENUS) {
      const r = dairyFreeOrder(m, false);
      if (r?.kind === 'order') expect([m.id, /절반만|작은 크기|나눠/.test(r.text)]).toEqual([m.id, false]);
    }
  });
});
