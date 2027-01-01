// 목록의 표시: 등급(부담 낮음·보통·부담 높음) 대신 많이 든 성분을 먼저 보인다(2026-12-28 유제품 쉬기 8주).
// 함께 볼 코드: src/client/lib/findings.ts, src/client/components/ui/ScorePill.tsx
import { describe, expect, it } from 'vitest';
import { finding, menuHasDairy, productHasDairy } from '../src/client/lib/findings.ts';
import { menuAxes } from '../src/client/lib/menu.ts';
import { FRANCHISE_MENUS, PRODUCTS } from '../src/shared/data/seedData.ts';
import { analyzeProduct } from '../src/shared/engine/productAnalysis.ts';
import { DEFAULT_PROFILE } from '../src/shared/types/domain.ts';

const ofProduct = (id: string) => {
  const p = PRODUCTS.find((x) => x.id === id)!;
  const r = analyzeProduct(p, DEFAULT_PROFILE);
  return finding(r.axes, productHasDairy(r.axes, p), r.matches);
};
const zero = { dairy: 0, sugar: 0, carb: 0, fat: 0 };

describe('finding', () => {
  it('스팸은 원재료에 백설탕이 있어도 당류 2g이라 많이 든 것이 없다(당류 없음이라고 하지 않는다)', () =>
    expect(ofProduct('p-spam')).toEqual({ label: '많이 든 것 없음', tone: 'neutral' }));
  it('초코에몽은 유제품 있음', () => expect(ofProduct('p-choco-emong')).toEqual({ label: '유제품 있음', tone: 'high' }));
  // 계획에는 포도 구미 젤리가 "당류 많음"으로 적혀 있었지만, 이 상품은 원재료에 유크림(우유)이 있어 유제품이 먼저다.
  it('포도 구미 젤리는 당류가 가장 많아도 유크림이 있어 유제품 있음이 먼저다', () =>
    expect(ofProduct('p-orion-grape-gummi')).toEqual({ label: '유제품 있음', tone: 'high' }));
  it('콜라는 당류 많음', () => expect(ofProduct('p-type-cola')).toEqual({ label: '당류 많음', tone: 'high' }));
  // QA-18(2027-01-01): 기름이 첫 원재료인데 "많이 든 것 없음"이었다. 점수는 그대로 두고 사실만 보인다.
  it('마요네즈와 다크초콜릿 85%는 기름이 앞쪽에 있다', () => {
    expect(ofProduct('p-type-mayonnaise')).toEqual({ label: '기름이 앞쪽에 있음', tone: 'neutral' });
    expect(ofProduct('p-dark-choco')).toEqual({ label: '기름이 앞쪽에 있음', tone: 'neutral' });
  });
  // QA-19(2027-01-01): 네 번째 뒤의 흰쌀·밀가루는 양을 모르니 "많음"이 아니다. 검은쌀은 흰쌀이 아니다.
  it('게맛살은 흰쌀·밀가루가 들어 있음, 베지밀 검은콩 두유는 흰쌀·밀가루가 아니라 당류 보통', () => {
    expect(ofProduct('p-type-crab-stick')).toEqual({ label: '흰쌀·밀가루 들어 있음', tone: 'neutral' });
    expect(ofProduct('p-vegemil-blackbean')).toEqual({ label: '당류 보통', tone: 'moderate' });
  });
  it('원재료 위치를 넘기지 않으면(메뉴) 전과 같다', () =>
    expect(finding({ ...zero, carb: 14 }, false)).toEqual({ label: '흰쌀·밀가루 많음', tone: 'high' }));

  it('상한의 0.7 이상인 항목 중 가장 큰 것', () => {
    // 당류 25/35 = 0.71, 흰쌀·밀가루 20/20 = 1
    expect(finding({ ...zero, sugar: 25, carb: 20 }, false)).toEqual({ label: '흰쌀·밀가루 많음', tone: 'high' });
    expect(finding({ ...zero, fat: 14 }, false)).toEqual({ label: '기름·지방 많음', tone: 'high' });
  });
  it('0.4 이상이면 보통', () => {
    expect(finding({ ...zero, sugar: 14 }, false)).toEqual({ label: '당류 보통', tone: 'moderate' });
    expect(finding({ ...zero, sugar: 13, carb: 7 }, false)).toEqual({ label: '많이 든 것 없음', tone: 'neutral' });
  });
  it('유제품이 있으면 다른 항목보다 먼저다', () => {
    expect(finding({ ...zero, sugar: 35 }, true)).toEqual({ label: '유제품 있음', tone: 'high' });
  });
  it('상품은 유제품 점수나 사람이 확인한 우유 표시로 유제품을 본다', () => {
    const p = PRODUCTS.find((x) => x.id === 'p-spam')!;
    expect(productHasDairy(zero, p)).toBe(false);
    expect(productHasDairy({ ...zero, dairy: 10 }, p)).toBe(true);
    expect(productHasDairy(zero, { ...p, milkOnLabel: true })).toBe(true);
    expect(productHasDairy(zero, { ...p, milkOnLabel: false })).toBe(false);
  });
  it('메뉴는 우유가 들었다고 알려진 것만 유제품 있음이다', () => {
    const latte = FRANCHISE_MENUS.find((m) => m.id === 'm-sb-latte')!;
    const kyochon = FRANCHISE_MENUS.find((m) => m.id === 'm-kyochon-original')!;
    expect(finding(menuAxes(latte), menuHasDairy(latte))).toEqual({ label: '유제품 있음', tone: 'high' });
    // 우유 여부를 모르는 메뉴는 유제품 점수가 있어도 "유제품 있음"이라고 단정하지 않는다.
    expect(menuHasDairy(kyochon)).toBe(false);
  });
  it('표시 이름에 "없음"은 "많이 든 것 없음" 하나뿐이고, 유제품이 없다는 말은 없다', () => {
    const labels = new Set([...PRODUCTS.map((p) => { const r = analyzeProduct(p, DEFAULT_PROFILE); return finding(r.axes, productHasDairy(r.axes, p), r.matches).label; }),
      ...FRANCHISE_MENUS.map((m) => finding(menuAxes(m), menuHasDairy(m)).label)]);
    for (const label of labels) expect([label, /없음/.test(label) && label !== '많이 든 것 없음']).toEqual([label, false]);
    expect([...labels].some((l) => /유제품 (없음|적음|보통)/.test(l))).toBe(false);
  });
});
