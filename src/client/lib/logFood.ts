/**
 * 식단 기록의 이름으로 내장 상품·메뉴를 찾아, 그림(ui/FoodIcon.tsx)을 고를 분류와 브랜드를 얻는다(피부 로그의 기록 줄).
 * 기록에는 이름만 저장된다(저장 형식은 바꾸지 않는다). 이름만으로 고르면 "뿌링클"과 목록의 그림이 달랐다.
 * - 메뉴 기록의 이름은 "브랜드 메뉴"(dining/DiningExplorer.tsx), 상품 기록은 상품 이름(result/ResultDrawer.tsx)이다.
 * - 직접 기록은 끝의 " (직접 기록)"을 떼고 이름으로만 고른다. 찾지 못한 이름(서버에만 있던 상품 등)도 이름으로 고른다.
 * 확인할 테스트: tests/foodKind.test.ts
 */
import { FRANCHISE_MENUS, PRODUCTS } from '../../shared/data/seedData.ts';
import { GENERAL_BRAND } from '../../shared/data/seedHelpers.ts';

type FoodItem = { name: string; category: string; brand?: string };

let index: Map<string, FoodItem> | null = null;
function build(): Map<string, FoodItem> {
  const map = new Map<string, FoodItem>();
  for (const p of PRODUCTS) map.set(p.name, { name: p.name, category: p.category, brand: p.brand });
  // 같은 이름의 상품이 있으면 상품이 먼저다(비빔밥). 그림은 이름으로 고르므로 어느 쪽이든 같다.
  for (const m of FRANCHISE_MENUS) if (!map.has(menuLogName(m))) map.set(menuLogName(m), { name: m.menuName, category: m.category, brand: m.brandName });
  return map;
}

/** 메뉴를 기록할 때의 이름. 브랜드가 없는 음식은 "일반 음식 비빔밥"이 아니라 "비빔밥"으로 남긴다. */
export const menuLogName = (m: { brandName: string; menuName: string }) => (m.brandName === GENERAL_BRAND ? m.menuName : `${m.brandName} ${m.menuName}`);

export function logFoodItem(logName: string): FoodItem {
  index ??= build();
  const name = logName.replace(/ \(직접 기록\)$/, '');
  return index.get(name) ?? { name, category: '' };
}
