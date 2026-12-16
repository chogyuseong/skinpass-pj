// @vitest-environment jsdom
// 등록되지 않은 바코드에서 사용자가 포장지에서 본 우유 표시를 남기고 바로 직접 기록하기(components/scanner/UnknownProductSheet.tsx).
// 사용자의 답은 앱이 검수한 정보가 아니므로 검수 결과와 같은 말·색으로 보이지 않고, 서버로 보내지 않는다(docs/decisions/0002, 0003).
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { globSync, readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UnknownProductSheet } from '../src/client/components/scanner/UnknownProductSheet.tsx';
import { MANUAL_AXIS_POINTS, estimateManual } from '../src/client/lib/manualLog.ts';
import { readLabelChecks, useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';

const CODE = '8801000000001';
const store = () => useSkinPassStore.getState();
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } }));
  vi.stubGlobal('fetch', fetchMock);
  localStorage.clear();
  store().resetAll();
  useSkinPassStore.setState({ onboarded: true });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const open = (onClose = () => {}) => {
  render(<UnknownProductSheet barcode={CODE} onClose={onClose} onSearch={() => {}} />);
  return screen.getByRole('dialog', { name: '등록되지 않은 상품' });
};
const answer = (sheet: HTMLElement, text: '있음' | '없음' | '모르겠음') => fireEvent.click(within(sheet).getByRole('button', { name: text }));

describe('포장지에서 본 우유 표시', () => {
  it('묻고, 답을 기기에만 저장한다(서버로 보내지 않는다)', () => {
    const sheet = open();
    expect(within(sheet).getByText("포장지의 알레르기 표시에 '우유'가 있나요?")).toBeTruthy();
    answer(sheet, '있음');
    expect(store().labelChecks).toMatchObject([{ code: CODE, milk: 'yes' }]);
    expect(JSON.parse(localStorage.getItem('skinpass') ?? '{}').state.labelChecks).toMatchObject([{ code: CODE, milk: 'yes' }]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('같은 바코드를 다시 비추면 내가 확인한 것이라고 보여 주고, 바꿀 수 있다', () => {
    store().setLabelCheck(CODE, 'no');
    const sheet = open();
    expect(within(sheet).getByText('내가 포장지에서 확인함: 우유 표시를 못 찾음 (앱이 검수한 정보 아님)')).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: '없음' }).getAttribute('aria-pressed')).toBe('true');
    answer(sheet, '있음');
    expect(within(sheet).getByText('내가 포장지에서 확인함: 우유 표시 있음 (앱이 검수한 정보 아님)')).toBeTruthy();
    expect(store().labelChecks).toMatchObject([{ code: CODE, milk: 'yes' }]);
  });

  it('모르겠음을 고르면 남긴 답을 지운다', () => {
    store().setLabelCheck(CODE, 'yes');
    const sheet = open();
    answer(sheet, '모르겠음');
    expect(store().labelChecks).toEqual([]);
    expect(within(sheet).queryByText(/내가 포장지에서 확인함/)).toBeNull();
    expect(within(sheet).getByRole('button', { name: '모르겠음' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('다른 바코드의 답은 보이지 않는다', () => {
    store().setLabelCheck('8801000000002', 'no');
    const sheet = open();
    expect(within(sheet).queryByText(/내가 포장지에서 확인함/)).toBeNull();
  });

  it('"없음"을 검수 결과처럼 보이지 않는다: 안전이라는 말이 없고, 검수 색을 쓰지 않으며, 다시 확인하라고 한다', () => {
    store().setLabelCheck(CODE, 'no');
    const sheet = open();
    expect(sheet.textContent).not.toMatch(/안전|보장|부담 낮음/);
    expect(sheet.innerHTML).not.toMatch(/clean/);
    expect(within(sheet).getByText(/먹을 때마다 포장지를 다시 확인하세요/)).toBeTruthy();
  });

  it('사용자의 답을 점수·판정·추천 코드에서 쓰지 않는다', () => {
    // 저장소와 미등록 안내 창 말고는 이 값을 읽지 않는다. 다른 곳에서 쓰려면 이 테스트와 결정 0002를 먼저 본다.
    const allowed = ['src/client/store/useSkinPassStore.ts', 'src/client/components/scanner/UnknownProductSheet.tsx'];
    const users = globSync('src/**/*.{ts,tsx}').map((f) => f.replaceAll('\\', '/')).filter((f) => /labelChecks|setLabelCheck|LabelCheck/.test(readFileSync(f, 'utf8')));
    expect(users.sort()).toEqual(allowed.sort());
  });

  it('잘못 저장된 값은 버린다', () => {
    expect(readLabelChecks(undefined)).toEqual([]);
    expect(readLabelChecks({ labelChecks: [{ code: CODE, milk: 'yes', at: new Date().toISOString() }, { code: 'abc', milk: 'yes', at: new Date().toISOString() }, { code: CODE, milk: 'safe', at: new Date().toISOString() }] }))
      .toHaveLength(1);
  });

  it('모든 기록을 지우면 함께 지운다', () => {
    store().setLabelCheck(CODE, 'yes');
    store().resetAll();
    expect(store().labelChecks).toEqual([]);
  });
});

describe('미등록 바코드에서 바로 직접 기록', () => {
  it('"있음"이라 답했으면 우유 항목을 미리 골라 둔 직접 기록 창을 열고, 기록하면 모두 닫는다', () => {
    const onClose = vi.fn();
    const sheet = open(onClose);
    answer(sheet, '있음');
    fireEvent.click(within(sheet).getByRole('button', { name: '이 상품 직접 기록하기' }));
    const manual = screen.getByRole('dialog', { name: '직접 기록' });
    expect(within(manual).getByText(`바코드 ${CODE}`)).toBeTruthy();
    expect(within(manual).getByRole('button', { name: /우유/ }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.change(within(manual).getByLabelText('음식 이름'), { target: { value: '편의점 빵' } });
    fireEvent.click(within(manual).getByRole('button', { name: `기록 (+${estimateManual(['dairy']).totalScore}pt)` }));
    expect(store().logs[0]).toMatchObject({ name: '편의점 빵 (직접 기록)', axes: { dairy: MANUAL_AXIS_POINTS.dairy } });
    expect(onClose).toHaveBeenCalled();
  });

  it('"없음"이나 답하지 않았으면 아무 항목도 미리 고르지 않는다', () => {
    const sheet = open();
    answer(sheet, '없음');
    fireEvent.click(within(sheet).getByRole('button', { name: '이 상품 직접 기록하기' }));
    const manual = screen.getByRole('dialog', { name: '직접 기록' });
    for (const b of within(manual).getAllByRole('button').filter((x) => x.hasAttribute('aria-pressed') && /우유|설탕|밀가루|튀김/.test(x.textContent ?? ''))) {
      expect(b.getAttribute('aria-pressed')).toBe('false');
    }
  });

  it('직접 기록 창을 그냥 닫으면 안내로 돌아온다', () => {
    const onClose = vi.fn();
    const sheet = open(onClose);
    fireEvent.click(within(sheet).getByRole('button', { name: '이 상품 직접 기록하기' }));
    const manual = screen.getByRole('dialog', { name: '직접 기록' });
    fireEvent.click(within(manual).getByRole('button', { name: '닫기' }));
    expect(screen.queryByRole('dialog', { name: '직접 기록' })).toBeNull();
    expect(screen.getByRole('dialog', { name: '등록되지 않은 상품' })).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('등록 요청은 그대로 바코드 숫자만 보낸다', async () => {
    const sheet = open();
    answer(sheet, '없음');
    fireEvent.click(within(sheet).getByRole('button', { name: '등록 요청하기' }));
    await waitFor(() => expect(store().requests.map((r) => r.code)).toEqual([CODE]));
    const body = String((fetchMock.mock.calls[0] as [unknown, RequestInit | undefined])[1]?.body ?? '');
    expect(JSON.parse(body)).toEqual({ barcode: CODE });
  });
});
