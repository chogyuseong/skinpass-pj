// @vitest-environment jsdom
// 카페·외식에서 "이 메뉴 먹었어요"를 여러 번 누르면 기록이 여러 개 생긴다(실제 휴대폰 확인, 2026-12-09).
// 한 번과 여러 번의 피드백이 같아 헷갈렸으므로, 오늘 몇 번째인지 버튼 위와 알림에 보여 준다.
// 함께 볼 코드: src/client/components/dining/DiningExplorer.tsx, src/client/store/useSkinPassStore.ts(addLog)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DiningExplorer } from '../src/client/components/dining/DiningExplorer.tsx';
import { useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';
import { FRANCHISE_MENUS } from '../src/shared/data/seedData.ts';

const store = () => useSkinPassStore.getState();
const menu = FRANCHISE_MENUS[0]!;
const name = `${menu.brandName} ${menu.menuName}`;

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
  localStorage.clear();
  store().resetAll();
  useSkinPassStore.setState({ onboarded: true, focusMenuId: menu.id });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const renderDining = () =>
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } })}><DiningExplorer /></QueryClientProvider>);

describe('카페·외식 메뉴를 여러 번 기록', () => {
  it('처음 누르면 평소 알림을 띄우고, 오늘 1번 기록했다고 보여 준다', () => {
    renderDining();
    expect(screen.queryByText(/오늘 \d+번 기록했습니다/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: `이 메뉴 먹었어요 (+${menu.totalScore}pt)` }));
    expect(store().logs).toHaveLength(1);
    expect(store().toast?.message).toBe('오늘 식단에 기록했습니다');
    expect(screen.getByText(/오늘 1번 기록했습니다/)).toBeTruthy();
    expect(screen.getByRole('button', { name: `한 번 더 먹었어요 (+${menu.totalScore}pt)` })).toBeTruthy();
  });

  it('두 번째로 누르면 알림과 표시가 2번째로 바뀐다', () => {
    renderDining();
    fireEvent.click(screen.getByRole('button', { name: `이 메뉴 먹었어요 (+${menu.totalScore}pt)` }));
    fireEvent.click(screen.getByRole('button', { name: `한 번 더 먹었어요 (+${menu.totalScore}pt)` }));
    expect(store().logs).toHaveLength(2);
    expect(store().toast?.message).toBe('오늘 2번째로 기록했습니다');
    expect(screen.getByText(/오늘 2번 기록했습니다/)).toBeTruthy();
  });

  it('알림에서 되돌리면 횟수도 줄어든다', () => {
    renderDining();
    fireEvent.click(screen.getByRole('button', { name: `이 메뉴 먹었어요 (+${menu.totalScore}pt)` }));
    fireEvent.click(screen.getByRole('button', { name: `한 번 더 먹었어요 (+${menu.totalScore}pt)` }));
    act(() => store().toast?.undo?.());
    expect(store().logs).toHaveLength(1);
    expect(screen.getByText(/오늘 1번 기록했습니다/)).toBeTruthy();
  });

  it('어제 먹은 같은 메뉴는 세지 않는다', () => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    useSkinPassStore.setState({ logs: [{ id: 'old', name, consumedAt: yesterday.toISOString(), totalScore: menu.totalScore, axes: { dairy: 0, sugar: 0, carb: 0, fat: 0 } }] });
    renderDining();
    expect(screen.queryByText(/오늘 \d+번 기록했습니다/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: `이 메뉴 먹었어요 (+${menu.totalScore}pt)` }));
    expect(store().toast?.message).toBe('오늘 식단에 기록했습니다');
    expect(screen.getByText(/오늘 1번 기록했습니다/)).toBeTruthy();
  });
});
