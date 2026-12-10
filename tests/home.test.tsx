// @vitest-environment jsdom
// 홈(대시보드, 2026-12-09 시안 반영): 앱을 열면 홈이 먼저 보이고, 오늘 부하·스캔으로 가기·최근 상품을 보여 준다.
// 함께 볼 코드: src/client/components/home/HomeView.tsx, src/client/components/layout/AppShell.tsx(탭과 부하 표시)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/client/App.tsx';
import { loadStatus } from '../src/client/components/home/HomeView.tsx';
import { useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';
import { DEFAULT_PROFILE } from '../src/shared/types/domain.ts';

const store = () => useSkinPassStore.getState();
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
  localStorage.clear();
  store().resetAll();
  useSkinPassStore.setState({ onboarded: true, tab: 'home' });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const mount = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } })}><App /></QueryClientProvider>);
const log = (totalScore: number, dairy = 0) => ({ id: String(Math.random()), name: '시험 상품', consumedAt: new Date().toISOString(), totalScore, axes: { dairy, sugar: 0, carb: 0, fat: 0 } });

describe('홈', () => {
  it('처음 상태는 홈 탭이다', () => {
    localStorage.clear();
    store().resetAll();
    expect(useSkinPassStore.getInitialState().tab).toBe('home');
  });

  it('오늘 부하와 하루 한도를 보여 주고, 글로도 상태를 알린다', () => {
    useSkinPassStore.setState({ logs: [log(30, 20)] });
    mount();
    expect(screen.getByRole('img', { name: '오늘 피부 부하 한도까지 여유' })).toBeTruthy();
    expect(screen.getAllByText('한도까지 여유').length).toBeGreaterThan(0);
    // 배점에 출처가 없어 홈에는 숫자를 보이지 않는다(lib/loadStatus.ts).
    expect(screen.queryByText('20pt')).toBeNull();
    expect(screen.queryByText('30')).toBeNull();
  });

  it('한도를 넘으면 한도를 넘었다고 알린다', () => {
    useSkinPassStore.setState({ logs: [log(80), log(40)] });
    mount();
    expect(screen.getAllByText('한도를 넘음').length).toBeGreaterThan(0);
    expect(screen.getByRole('img', { name: '오늘 피부 부하 한도를 넘음' })).toBeTruthy();
  });

  it('제목줄의 부하 표시는 홈에서는 숨기고 다른 탭에서는 보인다', () => {
    useSkinPassStore.setState({ logs: [log(80), log(40)] });
    mount();
    // 홈은 부하 카드가 같은 상태를 보여 주므로 제목줄에는 없다.
    expect(screen.queryByRole('button', { name: /오늘 피부 부하/ })).toBeNull();
    act(() => store().setTab('dining'));
    fireEvent.click(screen.getByRole('button', { name: /오늘 피부 부하 한도를 넘음/ }));
    expect(store().tab).toBe('log');
  });

  it('바코드 스캔하기를 누르면 스캔 탭으로 간다', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: '바코드 스캔하기' }));
    expect(store().tab).toBe('scan');
  });

  it('최근 확인한 상품이 없으면 예시 상품을 보여 주고, 누르면 결과를 연다', () => {
    mount();
    const list = screen.getByRole('region', { name: '예시 상품으로 체험하기' });
    fireEvent.click(within(list).getByRole('button', { name: /바나나맛 가공유/ }));
    expect(screen.getByRole('dialog', { name: '바나나맛 가공유 분석 결과' })).toBeTruthy();
  });

  it('최근 확인한 상품이 있으면 그것을 보여 준다', () => {
    useSkinPassStore.setState({ recentProductIds: ['p-maeil-soy'] });
    mount();
    const list = screen.getByRole('region', { name: '최근 확인한 상품' });
    expect(within(list).getAllByRole('button')).toHaveLength(1);
  });

  it('차단 모드에서는 목록이 왜 확인되지 않음인지 알린다', () => {
    useSkinPassStore.setState({ profile: { ...DEFAULT_PROFILE, strictDairyFree: true } });
    mount();
    expect(within(screen.getByRole('region', { name: '예시 상품으로 체험하기' })).getByText(/바코드를 비춘 상품만/)).toBeTruthy();
  });

  it('검색 버튼은 검색 창을 연다', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: '상품·메뉴 이름 또는 바코드 숫자로 찾기' }));
    expect(screen.getByRole('searchbox')).toBeTruthy();
  });

  it('부하 상태의 기준: 80% 넘으면 가까움, 100% 넘으면 넘음', () => {
    expect(loadStatus(80, 100).label).toBe('한도까지 여유');
    expect(loadStatus(81, 100).label).toBe('한도에 가까움');
    expect(loadStatus(100, 100).label).toBe('한도에 가까움');
    expect(loadStatus(101, 100).label).toBe('한도를 넘음');
  });
});
