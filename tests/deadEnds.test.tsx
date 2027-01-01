// @vitest-environment jsdom
// 막다른 길이 없는지(2026-12-31 화면 점검): 찾지 못한 검색에서 이어갈 곳, 홈에서 리포트로 가는 길, 기록이 없을 때의 상태.
// 함께 볼 코드: src/client/components/layout/AppShell.tsx(QuickSearch, LoadPill), home/HomeView.tsx(CheckinCard), log/SkinLogView.tsx(Report)
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/client/App.tsx';
import { useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';

const store = () => useSkinPassStore.getState();
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ products: [], menus: [] })));
  localStorage.clear();
  store().resetAll();
  useSkinPassStore.setState({ onboarded: true, tab: 'home' });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const mount = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } })}><App /></QueryClientProvider>);
const search = () => screen.getByRole('dialog', { name: '상품과 메뉴 검색' });
const open = () => fireEvent.click(screen.getByRole('button', { name: '검색' }));
const type = (value: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value } });

describe('찾지 못한 검색', () => {
  it('바코드 스캔으로 이어진다', async () => {
    mount(); open(); type('없는상품');
    fireEvent.click(await within(search()).findByRole('button', { name: '바코드 스캔' }));
    expect(store().tab).toBe('scan');
    expect(store().scanMode).toBe('barcode');
    expect(screen.queryByRole('dialog', { name: '상품과 메뉴 검색' })).toBeNull();
  });
  it('검색어를 이름으로 넣은 직접 기록을 열고, 기록하면 검색도 닫는다', async () => {
    mount(); open(); type('할머니 떡');
    fireEvent.click(await within(search()).findByRole('button', { name: '직접 기록' }));
    const sheet = screen.getByRole('dialog', { name: '직접 기록' });
    expect((within(sheet).getByLabelText('음식 이름') as HTMLInputElement).value).toBe('할머니 떡');
    // 아무것도 고르지 않으면 기록하지 않고 묻는다(QA-25). 들어 있던 것이 없는 음식이라 "해당 없음"을 고른다.
    fireEvent.click(within(sheet).getByRole('button', { name: /해당 없음/ }));
    fireEvent.click(within(sheet).getByRole('button', { name: /기록.*pt/ }));
    expect(store().logs.map((l) => l.name)).toEqual(['할머니 떡 (직접 기록)']);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('답을 기다리는 동안과 바코드 숫자를 넣는 중에는 버튼을 보이지 않는다', () => {
    mount(); open(); type('없는상품');
    expect(within(search()).queryByRole('button', { name: '직접 기록' })).toBeNull();
    type('12345678901');
    expect(within(search()).queryByRole('button', { name: '직접 기록' })).toBeNull();
  });
  it('빈 검색 창의 예시는 모두 결과가 있고, 누르면 포커스가 입력 칸에 남는다', async () => {
    mount(); open();
    const words = within(within(search()).getByRole('group', { name: '검색 예시' })).getAllByRole('button').map((b) => b.textContent!);
    for (const word of words) {
      type('');
      fireEvent.click(within(search()).getByRole('button', { name: word }));
      expect(document.activeElement).toBe(screen.getByRole('searchbox'));
      await waitFor(() => expect(within(search()).getAllByRole('button').length).toBeGreaterThan(1));
      expect(search().textContent).not.toMatch(/찾는 상품이 없습니다|찾는 중/);
    }
  });
});

describe('홈에서 리포트로', () => {
  it('체크인이 모자라면 예시 리포트를 열고 제목으로 포커스를 옮긴다', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: '예시 리포트' }));
    expect(store().tab).toBe('log');
    expect(screen.getByText('예시 데이터로 만든 화면입니다')).toBeTruthy();
    expect(document.activeElement?.textContent).toBe('내 피부 트리거 리포트');
  });
  it('예시로 연 뒤 다른 탭에 다녀오면 예시가 남지 않는다', () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: '예시 리포트' }));
    fireEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name: '홈' }));
    fireEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name: '피부 로그' }));
    expect(screen.queryByText('예시 데이터로 만든 화면입니다')).toBeNull();
  });
});

it('오늘 기록이 없으면 제목줄이 여유라고 하지 않는다', () => {
  useSkinPassStore.setState({ tab: 'dining' });
  mount();
  expect(screen.getByRole('button', { name: /오늘 피부 부하 아직 기록 없음/ })).toBeTruthy();
  expect(document.body.textContent).not.toContain('한도까지 여유');
});
