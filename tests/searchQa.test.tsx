// @vitest-environment jsdom
// 2027-01-01 점검의 검색·카페외식 항목.
// QA-20 낱말 여러 개 검색, QA-21 서버 답이 와도 줄 순서 유지와 초성의 앞머리 우선, QA-22 메뉴의 피하는 것 알림, QA-23 카페·외식 초성 검색, QA-26 숨은 함정 기준.
// 함께 볼 코드: src/shared/engine/search.ts, src/worker/repository/d1.ts, src/client/components/layout/AppShell.tsx, src/client/components/dining/
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/client/App.tsx';
import { useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';
import { FRANCHISE_MENUS, PRODUCTS } from '../src/shared/data/seedData.ts';
import { GENERAL_BRAND } from '../src/shared/data/seedHelpers.ts';
import {
  isDairyTrap, matchByAlias, matchMenus, matchMenusByInitials, matchProducts, matchProductsByInitials, searchWords, MAX_SEARCH_WORDS,
} from '../src/shared/engine/search.ts';
import type { FranchiseMenu } from '../src/shared/types/domain.ts';

const store = () => useSkinPassStore.getState();
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
  localStorage.clear();
  store().resetAll();
  useSkinPassStore.setState({ onboarded: true, cameraStarted: true });
  store().setTab('home');
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const mount = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } })}><App /></QueryClientProvider>);
const ids = (items: readonly { id: string }[]) => items.map((x) => x.id);
const all = { q: '', category: null, trapsOnly: false } as const;
const menusOf = (q: string) => matchMenus(FRANCHISE_MENUS, { ...all, q });

describe('QA-20 낱말 여러 개로 찾기', () => {
  it('"스타벅스 라떼"와 "라떼 스타벅스"는 스타벅스의 라떼 메뉴를 같게 찾는다', () => {
    const found = ids(menusOf('스타벅스 라떼'));
    expect(found).toEqual(expect.arrayContaining(['m-sb-latte', 'm-sb-dolce', 'm-sb-matcha']));
    expect(found.every((id) => FRANCHISE_MENUS.find((m) => m.id === id)!.brandName === '스타벅스')).toBe(true);
    expect([...ids(menusOf('라떼 스타벅스'))].sort()).toEqual([...found].sort());
  });
  it('이어진 말로 맞는 것이 위에 온다', () => {
    const make = (id: string, menuName: string): FranchiseMenu => ({ ...FRANCHISE_MENUS[0]!, id, brandName: '가게', menuName });
    const list = [make('a', '라떼 카페'), make('b', '카페 라떼')];
    expect(ids(matchMenus(list, { ...all, q: '카페 라떼' }))).toEqual(['b', 'a']);
    const products = [{ ...PRODUCTS[0]!, id: 'x', brand: '', name: '블랙 신라면' }, { ...PRODUCTS[0]!, id: 'y', brand: '', name: '신라면 블랙' }];
    expect(ids(matchProducts(products, '신라면 블랙'))).toEqual(['y', 'x']);
  });
  it('상품도 낱말 순서와 상관없이 찾는다', () => {
    expect(ids(matchProducts(PRODUCTS, '블랙 신라면'))).toEqual(['p-shin-black']);
    expect(ids(matchProducts(PRODUCTS, '농심 블랙'))).toEqual(['p-shin-black']);
  });
  it('"스벅 라떼"처럼 줄임말이 섞여도 낱말마다 이름이나 별칭에 있으면 찾는다', () => {
    const found = ids(matchByAlias(FRANCHISE_MENUS, '스벅 라떼'));
    expect(found).toEqual(expect.arrayContaining(['m-sb-latte', 'm-sb-dolce']));
    expect(found).not.toContain('m-sb-americano');
    expect(found.every((id) => FRANCHISE_MENUS.find((m) => m.id === id)!.brandName === '스타벅스')).toBe(true);
    // 한 글자 한글 낱말은 별칭에서 찾지 않는다(QA-04).
    expect(ids(matchByAlias(FRANCHISE_MENUS, '스 벅'))).toEqual([]);
  });
  it('낱말은 정해진 개수까지만 나누고 나머지는 마지막 낱말에 붙인다(기기와 서버가 같은 함수를 쓴다)', () => {
    expect(searchWords(' 스타벅스   라떼 ')).toEqual(['스타벅스', '라떼']);
    expect(searchWords('')).toEqual([]);
    const many = Array.from({ length: MAX_SEARCH_WORDS + 3 }, (_, i) => `w${i}`);
    const words = searchWords(many.join(' '));
    expect(words).toHaveLength(MAX_SEARCH_WORDS);
    expect(words.at(-1)).toBe(many.slice(MAX_SEARCH_WORDS - 1).join(''));
  });
  it('홈 검색과 카페·외식 검색에서 "스타벅스 라떼"로 메뉴가 나온다', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: '검색' }));
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '스타벅스 라떼' } });
    expect(within(screen.getByRole('dialog')).getAllByRole('button', { name: /카페 라떼\s*스타벅스/ })).toHaveLength(1);
    cleanup();
    store().setTab('dining');
    mount();
    fireEvent.change(screen.getByRole('searchbox', { name: '브랜드나 메뉴 이름' }), { target: { value: '스타벅스 라떼' } });
    expect(screen.getByText(`메뉴 ${menusOf('스타벅스 라떼').length}개`)).toBeTruthy();
    expect(menusOf('스타벅스 라떼').length).toBeGreaterThan(0);
  });
});

describe('QA-21 검색 줄의 자리', () => {
  it('"ㅅㄹㅁ"은 이름이 그 글자로 시작하는 상품이 위에 온다', () => {
    // 신라명과의 빵은 상호(신라명과)의 첫소리로 걸린다. 저장된 순서가 거꾸로여도 이름이 ㅅㄹㅁ으로 시작하는 신라면이 위다.
    const found = matchProductsByInitials([...PRODUCTS].reverse(), 'ㅅㄹㅁ');
    expect(found[0]!.id).toBe('p-shin-black');
    expect(ids(found).sort()).toEqual(['p-shilla-white-bread', 'p-shin-black']);
  });
  it('서버 답이 와도 먼저 보인 줄은 자리를 지키고 내용만 바뀐다. 서버에만 있는 상품은 아래에 붙는다', async () => {
    // 정해진 시간 대신 요청이 나갈 때와 화면이 바뀔 때까지 기다린다. 컴퓨터가 바쁘면 짧은 시간으로는 모자란다.
    let answer: ((r: Response) => void) | undefined;
    vi.stubGlobal('fetch', vi.fn((url: string) => (url.includes('/search') ? new Promise<Response>((r) => { answer = r; }) : Promise.reject(new TypeError('offline')))));
    mount();
    fireEvent.click(screen.getByRole('button', { name: '검색' }));
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '초코' } });
    const names = () => within(screen.getByRole('dialog')).getAllByRole('button').map((b) => b.textContent ?? '');
    const before = names();
    const local = matchProducts(PRODUCTS, '초코');
    expect(local.length).toBeGreaterThan(2);
    // 서버는 이름 가나다순으로 돌려준다(d1.ts). 첫 줄의 이름은 서버에서 바뀌었다.
    const server = [...local].reverse().map((p, i) => (i === local.length - 1 ? { ...p, name: `${p.name} 새 이름` } : p));
    const only = { ...local[0]!, id: 'b-server-only', barcode: null, name: '서버에만 있는 초코' };
    await waitFor(() => expect(answer).toBeDefined(), { timeout: 4000 });
    await act(async () => { answer!(Response.json({ products: [...server, only] })); });
    await waitFor(() => expect(names().some((t) => t.includes('서버에만 있는 초코'))).toBe(true), { timeout: 4000 });
    const after = names();
    const productRows = before.filter((t) => local.some((p) => t.includes(p.name)));
    expect(after[before.indexOf(productRows[0]!)]).toContain('새 이름');
    const firstName = local[0]!.name;
    expect(after.map((t) => t.replace(`${firstName} 새 이름`, firstName)).slice(0, productRows.length)).toEqual(before.slice(0, productRows.length));
    expect(after.findIndex((t) => t.includes('서버에만 있는 초코'))).toBe(productRows.length);
  });
});

describe('QA-23 카페·외식 초성 검색', () => {
  it('홈과 같은 메뉴를 찾고, 분류와 함정 필터가 함께 걸린다', () => {
    store().setTab('dining');
    mount();
    fireEvent.change(screen.getByRole('searchbox', { name: '브랜드나 메뉴 이름' }), { target: { value: 'ㅇㅁㄹㅋㄴ' } });
    const found = matchMenusByInitials(FRANCHISE_MENUS, 'ㅇㅁㄹㅋㄴ');
    expect(found.length).toBeGreaterThan(5);
    expect(screen.getByText(`메뉴 ${found.length}개`)).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox', { name: '브랜드나 메뉴 이름' }), { target: { value: 'ㄹㄸ' } });
    fireEvent.click(screen.getByRole('button', { name: '카페' }));
    fireEvent.click(screen.getByRole('checkbox'));
    const expected = matchMenusByInitials(FRANCHISE_MENUS, 'ㄹㄸ').filter((m) => m.category === 'cafe' && isDairyTrap(m));
    expect(screen.getByText(`메뉴 ${expected.length}개`)).toBeTruthy();
  });
});

describe('QA-26 숨은 함정', () => {
  const trap = (brand: string, name: string) => isDairyTrap(FRANCHISE_MENUS.find((m) => m.brandName === brand && m.menuName === name)!);
  it('이름이나 종류로 우유가 뻔한 메뉴는 함정이 아니다', () => {
    expect([trap('맥도날드', '치즈버거'), trap('맥도날드', '아이스크림콘'), trap('맥도날드', '바닐라 쉐이크'), trap('스타벅스', '카페 라떼'),
      trap('도미노피자', '포테이토'), trap('배스킨라빈스', '엄마는 외계인'), trap('스타벅스', '카푸치노'), trap('맥도날드', '오레오 맥플러리')]).toEqual([false, false, false, false, false, false, false, false]);
  });
  it('이름만 봐서는 우유를 알기 어려운 메뉴는 함정이다', () => {
    expect([trap('맥도날드', '빅맥'), trap('BHC', '뿌링클'), trap('파리바게뜨', '소금빵'), trap('배스킨라빈스', '레인보우 샤베트'), trap(GENERAL_BRAND, '부대찌개')]).toEqual([true, true, true, true, true]);
  });
  it('우유가 확인되지 않은 메뉴는 함정 표시에서 빠지지만 확인되지 않음과 펼친 설명은 남는다', () => {
    expect(trap('BBQ', '황금올리브치킨')).toBe(false);
    store().setTab('dining');
    mount();
    fireEvent.change(screen.getByRole('searchbox', { name: '브랜드나 메뉴 이름' }), { target: { value: '황금올리브치킨' } });
    const row = screen.getByRole('button', { name: /황금올리브치킨/ });
    expect(row.textContent).not.toContain('숨은 함정');
    fireEvent.click(row);
    const li = row.closest('li')!;
    expect(within(li).getByText('알아둘 점')).toBeTruthy();
    expect(within(li).queryByText('숨은 함정')).toBeNull();
    expect(li.textContent).toContain('배터와 염지 과정에');
    expect(li.textContent).toContain('우유 성분 여부가 확인되지 않은 메뉴입니다');
  });
  it('함정 메뉴의 펼친 칸 제목은 숨은 함정이다', () => {
    store().setTab('dining');
    mount();
    fireEvent.change(screen.getByRole('searchbox', { name: '브랜드나 메뉴 이름' }), { target: { value: '뿌링클' } });
    const row = screen.getByRole('button', { name: /^뿌링클/ });
    expect(row.textContent).toContain('숨은 함정');
    fireEvent.click(row);
    expect(within(row.closest('li')!).getByText('숨은 함정')).toBeTruthy();
  });
});

describe('QA-22 카페·외식 메뉴의 피하는 것 알림', () => {
  const open = (q: string, name: RegExp) => {
    store().setTab('dining');
    mount();
    fireEvent.change(screen.getByRole('searchbox', { name: '브랜드나 메뉴 이름' }), { target: { value: q } });
    const row = screen.getByRole('button', { name });
    fireEvent.click(row);
    return row.closest('li')!;
  };
  it('메뉴 이름에서 찾으면 펼친 칸 맨 위에 알린다. 찾지 못한 것은 확인하지 못했다고 함께 말한다', () => {
    store().setAvoids({ presets: ['shellfish', 'egg'], words: [] });
    const li = open('리아 새우', /^리아 새우/);
    const panel = li.querySelector('.expand-in')!;
    expect(panel.firstElementChild!.textContent).toContain('피하는 것이 들어 있습니다: 새우·게·조개(새우)');
    expect(panel.textContent).toContain('달걀은 메뉴에 재료 정보가 없어 확인하지 못했습니다. 매장에 물어보세요.');
  });
  it('못 찾으면 재료 정보가 없어 확인하지 못했다고 말한다', () => {
    store().setAvoids({ presets: ['shellfish'], words: [] });
    const li = open('빅맥', /^빅맥/);
    expect(li.querySelector('.expand-in')!.firstElementChild!.textContent).toBe('메뉴에는 재료 정보가 없어 고른 것은 확인하지 못했습니다. 매장에 물어보세요.');
  });
  it('브랜드 이름에서는 찾지 않는다', () => {
    store().setAvoids({ presets: ['caffeine'], words: [] });
    const li = open('메가 딸기라떼', /^딸기라떼/);
    expect(li.textContent).not.toContain('피하는 것이 들어 있습니다');
    expect(li.textContent).toContain('메뉴에는 재료 정보가 없어 고른 것은 확인하지 못했습니다');
  });
  it('고른 것이 없으면 아무것도 보이지 않는다', () => {
    const li = open('리아 새우', /^리아 새우/);
    expect(li.textContent).not.toMatch(/피하는 것|고른 것/);
  });
});
