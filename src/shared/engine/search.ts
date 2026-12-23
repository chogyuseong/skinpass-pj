/**
 * 상품·메뉴 검색과 거르기. 기기(내장 정보)와 서버(D1이 없을 때)가 함께 쓴다.
 *
 * D1에서는 같은 규칙을 SQL로 다시 구현하므로, 여기를 고치면 worker/repository/d1.ts도 같은 결과가 나오게 고친다.
 * tests/worker.test.ts가 두 구현의 결과를 같은 기대값으로 검사한다.
 */

import { SEARCH_ALIASES } from '../data/searchAliases.ts';
import type { FranchiseCategory, FranchiseMenu, Product } from '../types/domain.ts';

export const compact = (text: string) => text.normalize('NFKC').toLowerCase().replace(/\s+/g, '');

export function matchProducts(products: readonly Product[], query: string): Product[] {
  const q = compact(query);
  return q ? products.filter((p) => compact(p.brand + p.name).includes(q) || compact(p.name).includes(q)) : [];
}

// ── 초성 검색 ──
// "ㅅㄹㅁ"처럼 첫소리만 넣어도 찾게 한다. 내장된 상품과 메뉴에서만 찾는다.
// D1은 SQL로 초성을 뽑을 수 없다. 서버는 내장 상품에서 초성으로 고른 뒤 그 상품의 최신 정보를 돌려준다(D1에만 있는 상품은 초성으로 찾을 수 없다).
const INITIALS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';

/** 한글 글자를 첫소리로 바꾼다. 한글이 아닌 글자는 소문자로 그대로 둔다. 예) "신라면 블랙" → "ㅅㄹㅁㅂㄹ" */
export function initials(text: string): string {
  return [...compact(text)].map((char) => {
    const code = char.charCodeAt(0) - 0xac00;
    // 한글 음절은 (첫소리 19개 × 가운뎃소리 21개 × 끝소리 28개) 순서로 놓여 있어, 588로 나누면 첫소리 번호가 나온다.
    return code >= 0 && code <= 11171 ? INITIALS[Math.floor(code / 588)]! : char;
  }).join('');
}

// 검색어에는 compact를 쓰지 않는다. compact의 NFKC 정규화가 'ㅅ' 같은 낱자를 다른 코드(조합용 자모)로 바꿔 INITIALS와 맞지 않게 된다.
// 모음 없이 자음 둘을 이어 치면 겹받침 낱자 하나(ㄹ+ㅁ → ㄻ)로 합쳐 보내는 키보드가 있다. 다시 둘로 나눈다.
const CLUSTERS: Record<string, string> = { ㄳ: 'ㄱㅅ', ㄵ: 'ㄴㅈ', ㄶ: 'ㄴㅎ', ㄺ: 'ㄹㄱ', ㄻ: 'ㄹㅁ', ㄼ: 'ㄹㅂ', ㄽ: 'ㄹㅅ', ㄾ: 'ㄹㅌ', ㄿ: 'ㄹㅍ', ㅀ: 'ㄹㅎ', ㅄ: 'ㅂㅅ' };
const bare = (query: string) => [...query.replace(/\s+/g, '')].map((char) => CLUSTERS[char] ?? char).join('');

/** 첫소리만으로 된 검색어인지. 한 글자는 너무 많이 걸려서 두 글자부터 초성 검색으로 본다. */
export const isInitials = (query: string) => {
  const q = bare(query);
  return q.length >= 2 && [...q].every((char) => INITIALS.includes(char));
};

export const matchProductsByInitials = (products: readonly Product[], query: string): Product[] =>
  isInitials(query) ? products.filter((p) => initials(p.brand + p.name).includes(bare(query)) || initials(p.name).includes(bare(query))) : [];

export const matchMenusByInitials = (menus: readonly FranchiseMenu[], query: string): FranchiseMenu[] =>
  isInitials(query) ? menus.filter((m) => initials(m.brandName + m.menuName).includes(bare(query))) : [];

// ── 별칭 검색(영문·한글 줄임말) ──
// "almond"처럼 영문으로 치거나 "스벅"처럼 줄여 쳐도 찾게 한다. 별칭은 shared/data/searchAliases.ts에 있고, 기기에 내장된 상품과 메뉴에만 붙어 있다.

/** 영문(과 숫자, 띄어쓰기)만으로 된 검색어인지. 영문자가 두 글자 이상 있어야 한다. */
export const isLatin = (query: string) => /^[a-z0-9\s]+$/i.test(query) && (query.match(/[a-z]/gi) ?? []).length >= 2;

/**
 * 한글 음절(과 띄어쓰기)만으로 된 두 글자 이상의 검색어인지.
 * 한 글자는 받지 않는다. 별칭은 부분 일치라서 "우" 한 글자에 우유 음료가, "스"에 스타벅스 메뉴가 모두 걸린다.
 */
export const isHangulWord = (query: string) => /^[가-힣]{2,}$/.test(query.replace(/\s+/g, ''));

/** 별칭에 검색어가 들어 있는 항목을 찾는다. 상품과 메뉴에 함께 쓴다(둘 다 id가 있다). */
export function matchByAlias<T extends { id: string }>(items: readonly T[], query: string): T[] {
  if (!isLatin(query) && !isHangulWord(query)) return [];
  const q = compact(query);
  return items.filter((item) => (SEARCH_ALIASES[item.id] ?? []).some((alias) => compact(alias).includes(q)));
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
