import type { FranchiseCategory, FranchiseMenu, Product } from '../types/domain.ts';

export const compact = (text: string) => text.normalize('NFKC').toLowerCase().replace(/\s+/g, '');

export function matchProducts(products: readonly Product[], query: string): Product[] {
  const q = compact(query);
  return q ? products.filter((p) => compact(p.brand + p.name).includes(q) || compact(p.name).includes(q)) : [];
}

export interface FranchiseFilter {
  q: string;
  category: FranchiseCategory | null;
  trapsOnly: boolean;
}

/** 숨은 유제품 함정: 안내가 있고 유제품이 들어 있거나 확인되지 않은 메뉴 */
export const isDairyTrap = (m: FranchiseMenu) => m.hiddenTrapNote !== null && m.dairyStatus !== 'none';

export function matchMenus(menus: readonly FranchiseMenu[], { q, category, trapsOnly }: FranchiseFilter): FranchiseMenu[] {
  const needle = compact(q);
  return menus.filter(
    (m) => (!category || m.category === category) && (!trapsOnly || isDairyTrap(m)) && compact(m.brandName + m.menuName).includes(needle),
  );
}
