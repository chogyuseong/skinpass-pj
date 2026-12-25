// @vitest-environment jsdom
// 나머지 화면의 반응(2026-12-25 살아 움직이는 화면): 탭 전환, 목록 등장, 소개의 물방울, 고른 탭 표시.
// 움직임 자체는 CSS(index.css)이고, 여기서는 붙는 자리와 접근성(그림은 숨김, 이름은 그대로)을 지킨다.
// 함께 볼 코드: layout/AppShell.tsx, dining/DiningExplorer.tsx, onboarding/WelcomeSheet.tsx, ui/LoadDrop.tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/client/App.tsx';
import { LoadDrop } from '../src/client/components/ui/LoadDrop.tsx';
import { useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';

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

describe('탭', () => {
  it('본문은 탭을 바꿀 때마다 .view-in으로 들어온다', () => {
    mount();
    expect(screen.getByRole('main').className).toContain('view-in');
    act(() => store().setTab('dining'));
    expect(screen.getByRole('main').className).toContain('view-in');
  });
  it('고른 탭에만 알약 표시가 있고, 탭 이름은 그대로다', () => {
    mount();
    const nav = screen.getByRole('navigation', { name: '주 메뉴' });
    const home = within(nav).getByRole('button', { name: '홈' });
    expect(home.querySelector('[data-tab-pill]')).not.toBeNull();
    expect(within(nav).getByRole('button', { name: '프로필' }).querySelector('[data-tab-pill]')).toBeNull();
  });
});

describe('목록 등장', () => {
  it('카페·외식 목록은 처음 8줄까지만 차례로 올라온다', () => {
    useSkinPassStore.setState({ tab: 'dining' });
    mount();
    const rows = screen.getAllByRole('listitem').filter((li) => li.closest('main'));
    expect(rows.length).toBeGreaterThan(8);
    expect(rows.slice(0, 8).every((li) => li.classList.contains('rise-in'))).toBe(true);
    expect(rows.slice(8).some((li) => li.classList.contains('rise-in'))).toBe(false);
  });
});

describe('소개의 물방울', () => {
  it('소개 화면에 물방울이 있고, 장식이라 화면 읽기에서 숨긴다', () => {
    useSkinPassStore.setState({ onboarded: false });
    mount();
    const dialog = screen.getByRole('dialog', { name: '스킨패스 시작하기' });
    const drop = dialog.querySelector('.load-drop');
    expect(drop).not.toBeNull();
    expect(drop!.getAttribute('aria-hidden')).toBe('true');
    expect(within(dialog).queryByRole('img')).toBeNull();
  });
  it('장식 물방울은 이름과 role이 없다', () => {
    render(<LoadDrop load={40} budget={100} dayKey="2026-12-25" decorative />);
    expect(screen.queryByRole('img')).toBeNull();
    expect(document.querySelector('.load-drop')!.getAttribute('aria-label')).toBeNull();
  });
});
