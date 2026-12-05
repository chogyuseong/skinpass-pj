// @vitest-environment jsdom
// 먹은 양 고르기(고객 불편 분석 8번): 절반~2개를 고르면 점수를 그만큼 곱해 기록한다.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DiningExplorer } from '../src/client/components/dining/DiningExplorer.tsx';
import { SkinLogView } from '../src/client/components/log/SkinLogView.tsx';
import { ResultDrawer } from '../src/client/components/result/ResultDrawer.tsx';
import { scalePortion } from '../src/client/lib/portion.ts';
import { restore, useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';
import { FRANCHISE_MENUS, PRODUCTS } from '../src/shared/data/seedData.ts';
import { analyzeProduct, toPayload } from '../src/shared/engine/productAnalysis.ts';
import { DEFAULT_PROFILE } from '../src/shared/types/domain.ts';

const store = () => useSkinPassStore.getState();
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
  localStorage.clear();
  store().resetAll();
  useSkinPassStore.setState({ onboarded: true });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('양 계산', () => {
  it('점수와 축을 양만큼 곱하고 반올림한다', () =>
    expect(scalePortion({ axes: { dairy: 29, sugar: 15, carb: 0, fat: 1 }, totalScore: 72 }, 0.5)).toEqual({ axes: { dairy: 15, sugar: 8, carb: 0, fat: 1 }, totalScore: 36 }));
  it('1개면 그대로다', () =>
    expect(scalePortion({ axes: { dairy: 29, sugar: 15, carb: 0, fat: 0 }, totalScore: 72 }, 1)).toEqual({ axes: { dairy: 29, sugar: 15, carb: 0, fat: 0 }, totalScore: 72 }));
});

describe('저장', () => {
  const log = { id: 'a', name: '바나나맛 가공유', consumedAt: new Date().toISOString(), totalScore: 144, axes: { dairy: 58, sugar: 30, carb: 0, fat: 0 }, portion: 2 };
  it('2개를 먹은 기록은 새로 열어도 남는다', () => expect(restore({ logs: [log] }).logs).toEqual([log]));
  it('양이 없는 예전 기록도 읽는다', () => {
    const { portion: _, ...old } = { ...log, totalScore: 72, axes: { dairy: 29, sugar: 15, carb: 0, fat: 0 } };
    expect(restore({ logs: [old] }).logs).toHaveLength(1);
  });
  it('2개로도 나올 수 없는 점수는 버린다', () => expect(restore({ logs: [{ ...log, totalScore: 201 }] }).logs).toEqual([]));
  it('정해진 양이 아니면 버린다', () => expect(restore({ logs: [{ ...log, portion: 3 }] }).logs).toEqual([]));
});

describe('결과 화면에서 양 고르기', () => {
  const milk = PRODUCTS.find((p) => p.id === 'p-type-banana-milk')!;
  const score = analyzeProduct(milk, DEFAULT_PROFILE).totalScore;
  const open = () => {
    render(<ResultDrawer inspection={{ key: milk.id, payload: toPayload(milk), alternatives: [], sourceNote: null, freshness: null, product: milk, byBarcode: true }} trigger={null} onClose={() => {}} onLogged={() => {}} onProduct={() => {}} />);
    return screen.getByRole('dialog');
  };
  it('기본은 1개다', () => {
    const d = open();
    expect(within(d).getByRole('button', { name: '1개' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(d).getByRole('button', { name: `오늘 식단에 기록 (+${score}pt)` })).toBeTruthy();
  });
  it('절반을 고르면 점수가 반이 되고 그대로 기록한다', () => {
    const d = open();
    fireEvent.click(within(d).getByRole('button', { name: '절반' }));
    const half = Math.round(score / 2);
    expect(within(d).getByText(`기록하면 오늘 합계 ${half} / 100pt`)).toBeTruthy();
    fireEvent.click(within(d).getByRole('button', { name: `오늘 식단에 기록 (+${half}pt)` }));
    expect(store().logs[0]).toMatchObject({ name: '바나나맛 가공유', totalScore: half, portion: 0.5 });
  });
});

describe('메뉴에서 양 고르기', () => {
  it('2개를 고르면 점수가 두 배로 기록된다', () => {
    const menu = FRANCHISE_MENUS[0]!;
    useSkinPassStore.setState({ focusMenuId: menu.id });
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, networkMode: 'always' } } })}><DiningExplorer /></QueryClientProvider>);
    const picker = screen.getByRole('group', { name: '먹은 양' });
    fireEvent.click(within(picker).getByRole('button', { name: '2개' }));
    fireEvent.click(screen.getByRole('button', { name: `이 메뉴 먹었어요 (+${menu.totalScore * 2}pt)` }));
    expect(store().logs[0]).toMatchObject({ totalScore: menu.totalScore * 2, portion: 2 });
  });
});

describe('기록 목록', () => {
  it('1개가 아니면 양을 함께 보여 준다', () => {
    useSkinPassStore.setState({ logs: [{ id: 'a', name: '바나나맛 가공유', consumedAt: new Date().toISOString(), totalScore: 36, axes: { dairy: 15, sugar: 8, carb: 0, fat: 0 }, portion: 0.5 }] });
    render(<SkinLogView />);
    expect(screen.getByText('바나나맛 가공유 · 절반')).toBeTruthy();
  });
});
