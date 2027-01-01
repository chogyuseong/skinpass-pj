// @vitest-environment jsdom
// QA-11(2027-01-01): 홈이 아닌 탭에서 뒤로 가기를 누르면 앱 밖으로 나갔다. 홈이 아닌 탭에서는 홈으로, 홈에서는 앱 밖으로 가야 한다.
// 함께 볼 코드: src/client/lib/sheetHistory.ts(탭 겹과 창 겹), src/client/components/layout/AppShell.tsx(trackTab)
// jsdom의 history.back/forward/go는 바로 끝나지 않고 잠시 뒤에 popstate를 보낸다(실제 브라우저와 같다). 그래서 신호가 올 때까지 기다린다.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/client/App.tsx';
import { useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';

const store = () => useSkinPassStore.getState();
const settle = (ms = 30) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
const depth = () => (history.state as { sheetDepth?: number } | null)?.sheetDepth ?? 0;
// 브라우저의 뒤로/앞으로 가기. popstate가 온 뒤 앱이 맞출 시간까지 기다린다.
const travel = async (move: () => void) => {
  await act(async () => {
    const popped = new Promise<void>((r) => window.addEventListener('popstate', () => r(), { once: true }));
    move();
    await popped;
  });
  await settle();
};
const back = () => travel(() => history.back());
const forward = () => travel(() => history.forward());

beforeEach(async () => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ products: [], menus: [] })));
  localStorage.clear();
  store().resetAll();
  useSkinPassStore.setState({ onboarded: true, cameraStarted: false, tab: 'home' });
  // 앞 테스트가 남긴 칸 위에서 시작하더라도 지금 칸을 홈(0)으로 본다.
  history.replaceState(null, '');
});
afterEach(async () => { cleanup(); await settle(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const mount = async () => {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } })}><App /></QueryClientProvider>);
  await settle();
};
const tab = async (name: string) => {
  fireEvent.click(within(screen.getByRole('navigation', { name: '주 메뉴' })).getByRole('button', { name }));
  await settle();
};
const openSearch = async () => {
  fireEvent.click(screen.getByRole('button', { name: '검색' }));
  await settle();
  return screen.getByRole('dialog', { name: '상품과 메뉴 검색' });
};

describe('탭과 뒤로 가기(QA-11)', () => {
  it('홈이 아닌 탭에서 뒤로 가기를 누르면 홈으로 간다', async () => {
    await mount();
    await tab('카페·외식');
    expect(depth()).toBe(1);
    await back();
    expect(store().tab).toBe('home');
    expect(depth()).toBe(0);
  });

  it('탭을 여러 번 옮겨도 칸은 하나만 쌓여, 뒤로 가기 한 번에 홈이다', async () => {
    await mount();
    const push = vi.spyOn(history, 'pushState');
    await tab('카페·외식');
    await tab('피부 로그');
    await tab('프로필');
    await tab('스캔');
    expect(push).toHaveBeenCalledTimes(1);
    expect(depth()).toBe(1);
    await back();
    expect(store().tab).toBe('home');
    expect(depth()).toBe(0);
  });

  it('홈 탭을 직접 누르면 탭 칸을 빼서, 그 뒤의 뒤로 가기는 홈에서 누른 것과 같다', async () => {
    await mount();
    await tab('피부 로그');
    expect(depth()).toBe(1);
    await act(async () => {
      const popped = new Promise<void>((r) => window.addEventListener('popstate', () => r(), { once: true }));
      fireEvent.click(within(screen.getByRole('navigation', { name: '주 메뉴' })).getByRole('button', { name: '홈' }));
      await popped;
    });
    await settle();
    expect(store().tab).toBe('home');
    expect(depth()).toBe(0);
  });

  it('홈이 아닌 탭에서 창이 열려 있으면 뒤로 가기는 창만 닫고, 한 번 더 누르면 홈이다', async () => {
    await mount();
    await tab('카페·외식');
    await openSearch();
    expect(depth()).toBe(2);
    await back();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(store().tab).toBe('dining');
    await back();
    expect(store().tab).toBe('home');
  });

  it('홈에서 창이 열려 있으면 뒤로 가기는 창만 닫는다(QA-02)', async () => {
    await mount();
    await openSearch();
    expect(depth()).toBe(1);
    await back();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(store().tab).toBe('home');
    expect(depth()).toBe(0);
  });

  it('겹친 창도 위에서부터 하나씩 닫고, 그다음 홈으로 간다', async () => {
    await mount();
    await tab('피부 로그');
    fireEvent.click(screen.getByRole('button', { name: '직접 기록' }));
    await settle();
    await openSearch();
    expect(screen.getAllByRole('dialog')).toHaveLength(2);
    expect(depth()).toBe(3);
    await back();
    expect(screen.queryByRole('dialog', { name: '상품과 메뉴 검색' })).toBeNull();
    expect(screen.getByRole('dialog', { name: '직접 기록' })).toBeTruthy();
    await back();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(store().tab).toBe('log');
    await back();
    expect(store().tab).toBe('home');
  });

  it('창을 단추로 닫은 뒤의 뒤로 가기는 홈으로 간다(창 칸이 남지 않는다)', async () => {
    await mount();
    await tab('피부 로그');
    fireEvent.click(screen.getByRole('button', { name: '직접 기록' }));
    await settle();
    expect(depth()).toBe(2);
    await act(async () => {
      const popped = new Promise<void>((r) => window.addEventListener('popstate', () => r(), { once: true }));
      fireEvent.click(within(screen.getByRole('dialog', { name: '직접 기록' })).getByRole('button', { name: '닫기' }));
      await popped;
    });
    await settle();
    expect(depth()).toBe(1);
    await back();
    expect(store().tab).toBe('home');
    expect(depth()).toBe(0);
  });

  it('홈의 검색에서 메뉴를 누르면 창이 닫히며 카페·외식으로 가고, 칸은 하나다. 뒤로 가기는 홈으로 간다', async () => {
    await mount();
    const sheet = await openSearch();
    const push = vi.spyOn(history, 'pushState');
    const go = vi.spyOn(history, 'go');
    fireEvent.change(within(sheet).getByRole('searchbox'), { target: { value: '아메리카노' } });
    await settle();
    fireEvent.click(within(sheet).getAllByRole('button').find((b) => /아메리카노/.test(b.textContent ?? '') && /스타벅스/.test(b.textContent ?? ''))!);
    await settle(60);
    expect(screen.queryByRole('dialog', { name: '상품과 메뉴 검색' })).toBeNull();
    expect(store().tab).toBe('dining');
    expect(depth()).toBe(1);
    // 창 칸이 탭 칸으로 바뀔 뿐이라 칸을 쌓거나 빼지 않는다.
    expect(push).not.toHaveBeenCalled();
    expect(go).not.toHaveBeenCalled();
    await back();
    expect(store().tab).toBe('home');
    expect(depth()).toBe(0);
  });

  it('앞으로 가기로 빠진 칸에 돌아와도 아무것도 다시 열지 않고, 그 뒤에 옮긴 탭이 그 칸을 물려받는다', async () => {
    await mount();
    await tab('카페·외식');
    await back();
    expect(store().tab).toBe('home');
    await forward();
    expect(store().tab).toBe('home');
    expect(screen.queryByRole('dialog')).toBeNull();
    const length = history.length;
    await tab('피부 로그');
    // 칸을 새로 쌓지 않고 앞으로 가기로 온 칸을 쓴다.
    expect(history.length).toBe(length);
    expect(depth()).toBe(1);
    await back();
    expect(store().tab).toBe('home');
  });
});

describe('새로고침 뒤(QA-11)', () => {
  it('탭 칸 위에서 새로고침하면 홈에서 시작하고 칸의 숫자를 0으로 고치며, 탭을 옮기면 다시 칸을 얻는다', async () => {
    vi.resetModules();
    history.replaceState({ sheetDepth: 1 }, '');
    const go = vi.spyOn(history, 'go');
    const { trackTab } = await import('../src/client/lib/sheetHistory.ts');
    await settle();
    expect(go).not.toHaveBeenCalled();
    expect(depth()).toBe(0);
    let home = 0;
    trackTab(() => { home++; });
    await settle();
    expect(depth()).toBe(1);
    await back();
    expect(home).toBe(1);
    trackTab(null);
    await settle();
    expect(go).not.toHaveBeenCalled();
  });
});
