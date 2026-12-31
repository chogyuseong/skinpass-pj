// @vitest-environment jsdom
// 나머지 화면의 반응(2026-12-25 살아 움직이는 화면): 탭 전환, 목록 등장, 소개의 물방울, 고른 탭 표시.
// 움직임 자체는 CSS(index.css)이고, 여기서는 붙는 자리와 접근성(그림은 숨김, 이름은 그대로)을 지킨다.
// 함께 볼 코드: layout/AppShell.tsx, dining/DiningExplorer.tsx, onboarding/WelcomeSheet.tsx, ui/LoadDrop.tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/client/App.tsx';
import { LoadDrop } from '../src/client/components/ui/LoadDrop.tsx';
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

describe('탭', () => {
  it('본문은 탭을 바꿀 때마다 .view-in으로 들어온다', () => {
    mount();
    expect(screen.getByRole('main').className).toContain('view-in');
    act(() => store().setTab('dining'));
    expect(screen.getByRole('main').className).toContain('view-in');
  });
  it('고른 탭 표시는 하나이고 고른 칸으로 옮겨 가며, 탭 이름은 그대로다', () => {
    mount();
    const nav = screen.getByRole('navigation', { name: '주 메뉴' });
    const pills = () => [...nav.querySelectorAll<HTMLElement>('[data-tab-pill]')].map((p) => [p.dataset.tabPill, p.style.getPropertyValue('--tab')]);
    expect(pills()).toEqual([['home', '0']]);
    fireEvent.click(within(nav).getByRole('button', { name: '프로필' }));
    expect(pills()).toEqual([['profile', '4']]);
    expect(screen.getByRole('main').style.getPropertyValue('--dir')).toBe('1');
    fireEvent.click(within(nav).getByRole('button', { name: '홈' }));
    expect(screen.getByRole('main').style.getPropertyValue('--dir')).toBe('-1');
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

describe('차단 모드에서는 목록이 움직이지 않는다(판정이 바로 보여야 한다)', () => {
  const strict = () => useSkinPassStore.setState({ profile: { ...DEFAULT_PROFILE, strictDairyFree: true } });
  const risen = () => document.querySelectorAll('.rise-in').length;
  it('홈', () => {
    mount();
    expect(risen()).toBeGreaterThan(0);
    cleanup();
    strict();
    mount();
    expect(risen()).toBe(0);
  });
  it('카페·외식', () => {
    strict();
    useSkinPassStore.setState({ tab: 'dining' });
    mount();
    expect(screen.getAllByRole('listitem').length).toBeGreaterThan(8);
    expect(risen()).toBe(0);
  });
  it('스캔의 예시 목록', () => {
    strict();
    useSkinPassStore.setState({ tab: 'scan' });
    mount();
    fireEvent.click(screen.getByRole('button', { name: '예시 상품으로 바로 체험' }));
    expect(within(screen.getByRole('dialog')).getAllByRole('button').length).toBeGreaterThan(1);
    expect(risen()).toBe(0);
  });
});

// 움직임 규칙이 엉뚱한 선택자에 붙으면 화면 테스트로는 잡히지 않는다(jsdom은 CSS를 움직이지 않는다). 그래서 index.css의 글을 읽어 지킨다.
describe('index.css의 움직임 규칙', () => {
  const css = readFileSync('src/client/index.css', 'utf8');
  it('움직임 줄이기는 모든 요소(와 ::before, ::after)의 움직임을 끄고 전환을 바로 끝낸다', () => {
    const block = /@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? '';
    const rule = /([^{}]+)\{([^}]*)\}/.exec(block);
    expect(rule?.[1]?.split(',').map((x) => x.trim())).toEqual(['*', '*::before', '*::after']);
    expect(rule?.[2]).toContain('animation: none !important');
    expect(rule?.[2]).toContain('transition-duration: 0.01ms !important');
  });
  it('물방울은 화면 밖이거나 창이 위를 덮으면 멈춘다(소개 창 안의 물방울은 빼고)', () => {
    expect(css).toMatch(/\.load-drop\[data-offscreen='true'\] \*, body:has\(dialog\[open\]\) \.load-drop:not\(dialog\[open\] \.load-drop\) \* \{ animation-play-state: paused; \}/);
  });
});
