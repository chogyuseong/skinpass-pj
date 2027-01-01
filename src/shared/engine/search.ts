/**
 * 상품·메뉴 검색과 거르기. 기기(내장 정보)와 서버(D1이 없을 때)가 함께 쓴다.
 *
 * D1에서는 같은 규칙을 SQL로 다시 구현하므로, 여기를 고치면 worker/repository/d1.ts도 같은 결과가 나오게 고친다.
 * tests/worker.test.ts가 두 구현의 결과를 같은 기대값으로 검사한다.
 *
 * 이름 검색(2027-01-01, QA-20): 검색어를 띄어쓰기로 나눈 낱말(searchWords)이 "브랜드+이름"에 모두 들어 있으면 순서와 상관없이 찾는다.
 * "스타벅스 라떼", "라떼 스타벅스" 모두 된다. 검색어 전체가 이어진 말로 들어 있는 것을 위에 둔다(그 안에서는 원래 순서).
 * D1도 같은 낱말 목록을 JSON 하나로 바인딩해 한 번의 SQL로 찾는다. 낱말 수는 MAX_SEARCH_WORDS까지다.
 */

import { SEARCH_ALIASES } from '../data/searchAliases.ts';
import type { FranchiseCategory, FranchiseMenu, Product } from '../types/domain.ts';

export const compact = (text: string) => text.normalize('NFKC').toLowerCase().replace(/\s+/g, '');

/** 낱말 수의 상한. 넘으면 나머지 낱말을 마지막 낱말에 이어 붙인다(더 좁게 찾는다). 검색어는 40자까지라 보통은 닿지 않는다. */
export const MAX_SEARCH_WORDS = 6;

/** 검색어를 낱말로 나눈다. 낱말은 compact와 같게 다듬는다(NFKC, 소문자). 서버 SQL도 이 목록을 그대로 받는다. */
export function searchWords(query: string): string[] {
  const words = query.normalize('NFKC').toLowerCase().split(/\s+/).filter(Boolean);
  return words.length <= MAX_SEARCH_WORDS ? words : [...words.slice(0, MAX_SEARCH_WORDS - 1), words.slice(MAX_SEARCH_WORDS - 1).join('')];
}

/** 검색어 전체가 이어진 말로 맞는 것을 앞에 둔다. 나머지 순서는 그대로다. */
function wholeFirst<T>(items: readonly T[], text: (item: T) => string, query: string): T[] {
  const whole = compact(query);
  const near = items.filter((item) => text(item).includes(whole));
  return [...near, ...items.filter((item) => !near.includes(item))];
}

const productText = (p: Product) => compact(p.brand + p.name);
const menuText = (m: FranchiseMenu) => compact(m.brandName + m.menuName);

export function matchProducts(products: readonly Product[], query: string): Product[] {
  const words = searchWords(query);
  if (words.length === 0) return [];
  return wholeFirst(products.filter((p) => words.every((w) => productText(p).includes(w))), productText, query);
}

// ── 초성 검색 ──
// "ㅅㄹㅁ"처럼 첫소리만 넣어도 찾게 한다. 내장된 상품과 메뉴에서만 찾는다.
// D1은 SQL로 초성을 뽑을 수 없다. 서버는 내장 상품에서 초성으로 고른 뒤 그 상품의 최신 정보를 돌려준다(D1에만 있는 상품은 초성으로 찾을 수 없다).
// 상품(메뉴) 이름이 그 첫소리로 시작하는 것을 위에 둔다. 상호의 첫소리로 걸린 것(신라명과의 빵)이 신라면보다 위에 오지 않게 한다(QA-21).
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

/** 이름이 첫소리 q로 시작하는 것을 앞에 둔다. */
function startFirst<T>(items: readonly T[], name: (item: T) => string, q: string): T[] {
  const head = items.filter((item) => initials(name(item)).startsWith(q));
  return [...head, ...items.filter((item) => !head.includes(item))];
}

export function matchProductsByInitials(products: readonly Product[], query: string): Product[] {
  if (!isInitials(query)) return [];
  const q = bare(query);
  return startFirst(products.filter((p) => initials(p.brand + p.name).includes(q) || initials(p.name).includes(q)), (p) => p.name, q);
}

export function matchMenusByInitials(menus: readonly FranchiseMenu[], query: string): FranchiseMenu[] {
  if (!isInitials(query)) return [];
  const q = bare(query);
  return startFirst(menus.filter((m) => initials(m.brandName + m.menuName).includes(q)), (m) => m.menuName, q);
}

// ── 별칭 검색(영문·한글 줄임말) ──
// "almond"처럼 영문으로 치거나 "스벅"처럼 줄여 쳐도 찾게 한다. 별칭은 shared/data/searchAliases.ts에 있고, 기기에 내장된 상품과 메뉴에만 붙어 있다.
// 낱말이 여럿이면 낱말마다 이름이나 별칭에 있으면 된다("스벅 라떼", QA-20). 낱말 하나는 별칭에 있어야 한다(모두 이름에 있으면 이름 검색이 이미 찾는다).

/** 영문(과 숫자, 띄어쓰기)만으로 된 검색어인지. 영문자가 두 글자 이상 있어야 한다. */
export const isLatin = (query: string) => /^[a-z0-9\s]+$/i.test(query) && (query.match(/[a-z]/gi) ?? []).length >= 2;

/**
 * 한글 음절(과 띄어쓰기)만으로 된 두 글자 이상의 검색어인지.
 * 한 글자는 받지 않는다. 별칭은 부분 일치라서 "우" 한 글자에 우유 음료가, "스"에 스타벅스 메뉴가 모두 걸린다.
 */
export const isHangulWord = (query: string) => /^[가-힣]{2,}$/.test(query.replace(/\s+/g, ''));

type Searchable = { id: string } & ({ brand: string; name: string } | { brandName: string; menuName: string });
const nameText = (item: Searchable) => compact('menuName' in item ? item.brandName + item.menuName : item.brand + item.name);
/** 별칭에서 찾아도 되는 낱말인지(영문 두 글자 이상이거나 한글 두 글자 이상) */
const aliasable = (word: string) => isLatin(word) || isHangulWord(word);

/** 별칭으로 찾은 항목. 상품과 메뉴에 함께 쓴다. */
export function matchByAlias<T extends Searchable>(items: readonly T[], query: string): T[] {
  const words = searchWords(query);
  if (!words.some(aliasable)) return [];
  return items.filter((item) => {
    const aliases = (SEARCH_ALIASES[item.id] ?? []).map(compact);
    const inAlias = (word: string) => aliasable(word) && aliases.some((alias) => alias.includes(word));
    const name = nameText(item);
    return words.some(inAlias) && words.every((word) => inAlias(word) || name.includes(word));
  });
}

export interface FranchiseFilter {
  q: string;
  category: FranchiseCategory | null;
  trapsOnly: boolean;
}

/**
 * 이름이나 종류만 봐도 우유가 든 것이 뻔한 메뉴(2027-01-01, QA-26). 이런 메뉴는 "숨은 함정"이 아니다.
 * - words: 메뉴 이름(띄어쓰기 무시)에 이 말이 있으면 뻔하다. 치즈버거, 카페 라떼, 아이스크림콘, 바닐라 쉐이크 등.
 * - categories, brands: 종류로 뻔한 것. 피자는 치즈가 주재료이고, 배스킨라빈스는 아이스크림 가게다.
 * - hidden: 위에 걸려도 함정으로 두는 말. 샤베트는 과일 맛이라 우유가 없어 보이지만 우유 성분이 들어가고, 피자 가게의 치킨텐더는 튀김옷에 우유가 있다.
 * 서버(worker/repository/d1.ts)는 이 목록을 JSON 하나로 바인딩해 같은 조건을 SQL로 건다. 말을 고치면 양쪽이 함께 바뀐다.
 */
export const OBVIOUS_DAIRY = {
  words: ['치즈', '모짜', '라떼', '우유', '밀크', '크림', '요거트', '요구르트', '아이스크림', '소프트콘', '쉐이크', '선데이', '맥플러리', '카푸치노', '프라푸치노', '모카', '마키아또'],
  categories: ['pizza'],
  brands: ['배스킨라빈스'],
  hidden: ['샤베트', '텐더'],
} as const;

const has = (m: FranchiseMenu, words: readonly string[]) => words.some((w) => compact(m.menuName).includes(w));
const looksDairy = (m: FranchiseMenu) =>
  (OBVIOUS_DAIRY.categories as readonly string[]).includes(m.category) || (OBVIOUS_DAIRY.brands as readonly string[]).includes(m.brandName) || has(m, OBVIOUS_DAIRY.words);

/**
 * 숨은 유제품 함정: 유제품이 든 것으로 알려졌고(contains) 안내가 있으며, 이름과 종류만으로는 우유를 알기 어려운 메뉴.
 * 우유가 확인되지 않은 메뉴(unverified)는 함정 표시에서 빠진다. 목록의 "확인되지 않음"과 펼친 설명은 그대로 보인다(2027-01-01, QA-26).
 */
export const isDairyTrap = (m: FranchiseMenu) =>
  m.hiddenTrapNote !== null && m.dairyStatus === 'contains' && (has(m, OBVIOUS_DAIRY.hidden) || !looksDairy(m));

export function matchMenus(menus: readonly FranchiseMenu[], { q, category, trapsOnly }: FranchiseFilter): FranchiseMenu[] {
  const words = searchWords(q);
  return wholeFirst(
    menus.filter((m) => (!category || m.category === category) && (!trapsOnly || isDairyTrap(m)) && words.every((w) => menuText(m).includes(w))),
    menuText, q,
  );
}
