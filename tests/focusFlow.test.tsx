// @vitest-environment jsdom
// QA-05: 누른 버튼이 화면에서 사라져 포커스가 body로 떨어지는 곳. 화면 읽기 프로그램이 처음으로 돌아가지 않게 옮긴다.
// 함께 볼 코드: src/client/components/layout/AppShell.tsx(main), src/client/components/log/SkinLogView.tsx
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/client/App.tsx';
import { SkinLogView } from '../src/client/components/log/SkinLogView.tsx';
import { useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';

const store = () => useSkinPassStore.getState();
const AXES = { dairy: 10, sugar: 0, carb: 0, fat: 0 };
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
// jsdom의 fireEvent.click은 포커스를 옮기지 않는다. 실제 누르기처럼 먼저 포커스를 준다.
const press = (button: HTMLElement) => { act(() => button.focus()); fireEvent.click(button); };

describe('탭이 바뀔 때', () => {
  it('처음 열 때는 포커스를 옮기지 않는다', () => {
    mount();
    expect(document.activeElement).toBe(document.body);
  });
  it('화면 안의 버튼으로 탭이 바뀌어 포커스를 잃으면 본문(main)으로 옮긴다', () => {
    mount();
    press(screen.getByRole('button', { name: '바코드 스캔하기' }));
    expect(store().tab).toBe('scan');
    const main = screen.getByRole('main');
    expect(document.activeElement).toBe(main);
    expect(main.getAttribute('tabindex')).toBe('-1');
  });
  it('아래쪽 탭 버튼처럼 포커스가 남아 있으면 건드리지 않는다', () => {
    mount();
    const nav = screen.getByRole('navigation', { name: '주 메뉴' });
    const tab = within(nav).getByRole('button', { name: /피부 로그/ });
    press(tab);
    expect(store().tab).toBe('log');
    expect(document.activeElement).toBe(tab);
  });
  it('알림으로 열려 탭이 바뀌어도(포커스를 가진 적 없음) 옮기지 않는다', () => {
    mount();
    act(() => store().setTab('log'));
    expect(document.activeElement).toBe(document.body);
  });
});

describe('시작 안내를 마칠 때', () => {
  it('창이 닫혀 포커스를 잃으면 본문으로 옮긴다', () => {
    useSkinPassStore.setState({ onboarded: false });
    mount();
    const welcome = () => screen.getByRole('dialog', { name: '스킨패스 시작하기' });
    press(within(welcome()).getByRole('button', { name: '바로 시작하기' }));
    press(within(welcome()).getByRole('button', { name: '아니요' }));
    press(within(welcome()).getByRole('button', { name: /시작/ }));
    expect(store().onboarded).toBe(true);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('main'));
  });
});

describe('피부 로그', () => {
  it('식단 기록을 지우면 "식단 기록" 제목으로 옮긴다', () => {
    store().addLog({ name: '과자', axes: AXES, totalScore: 10 });
    store().addLog({ name: '우유', axes: AXES, totalScore: 10 });
    render(<SkinLogView />);
    press(screen.getByRole('button', { name: '과자 기록 삭제' }));
    expect(store().logs.map((l) => l.name)).toEqual(['우유']);
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: '식단 기록' }));
  });
  it('리포트 미리보기를 누르거나 예시를 지우면 리포트 제목으로 옮긴다', () => {
    render(<SkinLogView />);
    press(screen.getByRole('button', { name: /리포트 미리보기/ }));
    expect(screen.getByText('예시 데이터로 만든 화면입니다')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: '내 피부 트리거 리포트' }));
    press(screen.getByRole('button', { name: '예시 지우기' }));
    expect(screen.queryByText('예시 데이터로 만든 화면입니다')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: '내 피부 트리거 리포트' }));
  });
});
