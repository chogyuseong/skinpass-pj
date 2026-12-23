// @vitest-environment jsdom
// 등록되지 않은 음식 직접 기록(고객 불편 분석 8번): 들어 있던 것을 골라 어림 점수로 기록한다.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SkinLogView } from '../src/client/components/log/SkinLogView.tsx';
import { MANUAL_AXIS_POINTS, estimateManual } from '../src/client/lib/manualLog.ts';
import { useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';
import { AXIS_LIMITS, synergyFor } from '../src/shared/engine/skinLoadEngine.ts';

const store = () => useSkinPassStore.getState();
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  localStorage.clear();
  store().resetAll();
  useSkinPassStore.setState({ onboarded: true });
});
afterEach(() => cleanup());

describe('어림 점수', () => {
  it('아무것도 고르지 않으면 0점이다', () => expect(estimateManual([])).toEqual({ axes: { dairy: 0, sugar: 0, carb: 0, fat: 0 }, totalScore: 0 }));
  it('고른 축만 점수를 넣고, 엔진과 같은 규칙으로 시너지를 더한다', () => {
    const r = estimateManual(['dairy', 'sugar']);
    expect(r.axes).toEqual({ dairy: MANUAL_AXIS_POINTS.dairy, sugar: MANUAL_AXIS_POINTS.sugar, carb: 0, fat: 0 });
    expect(r.totalScore).toBe(MANUAL_AXIS_POINTS.dairy + MANUAL_AXIS_POINTS.sugar + synergyFor(r.axes));
  });
  it('축의 상한을 넘지 않고 총점은 100을 넘지 않는다', () => {
    const r = estimateManual(['dairy', 'sugar', 'carb', 'fat']);
    for (const axis of ['dairy', 'sugar', 'carb', 'fat'] as const) expect(r.axes[axis]).toBeLessThanOrEqual(AXIS_LIMITS[axis]);
    expect(r.totalScore).toBeLessThanOrEqual(100);
  });
});

describe('직접 기록 화면', () => {
  const openSheet = () => {
    render(<SkinLogView />);
    fireEvent.click(screen.getByRole('button', { name: '직접 기록' }));
    return screen.getByRole('dialog', { name: '직접 기록' });
  };
  it('이름과 들어 있던 것을 골라 기록한다', () => {
    const sheet = openSheet();
    fireEvent.change(within(sheet).getByLabelText('음식 이름'), { target: { value: '엄마표 떡볶이' } });
    fireEvent.click(within(sheet).getByRole('button', { name: /설탕/ }));
    fireEvent.click(within(sheet).getByRole('button', { name: /밀가루/ }));
    const expected = estimateManual(['sugar', 'carb']).totalScore;
    fireEvent.click(within(sheet).getByRole('button', { name: `기록 (+${expected}pt)` }));
    expect(store().logs[0]).toMatchObject({ name: '엄마표 떡볶이 (직접 기록)', totalScore: expected });
    expect(screen.queryByRole('dialog', { name: '직접 기록' })).toBeNull();
  });
  it('어림 점수라고 알린다', () => {
    const sheet = openSheet();
    expect(within(sheet).getByText(/어림잡은 점수/)).toBeTruthy();
  });
  it('이름이 없으면 기록하지 않고 묻는다', () => {
    const sheet = openSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: /^기록/ }));
    expect(within(sheet).getByRole('alert').textContent).toContain('이름');
    expect(store().logs).toEqual([]);
  });
  it('이름 오류를 입력 칸과 연결하고 입력 칸으로 포커스를 옮긴다(QA-09)', () => {
    const sheet = openSheet();
    const input = within(sheet).getByLabelText('음식 이름');
    expect(input.getAttribute('aria-invalid')).toBeNull();
    const button = within(sheet).getByRole('button', { name: /^기록/ });
    button.focus();
    fireEvent.click(button);
    const alert = within(sheet).getByRole('alert');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('aria-describedby')?.split(' ')).toContain(alert.id);
    expect(document.activeElement).toBe(input);
    fireEvent.change(input, { target: { value: '떡' } });
    expect(input.getAttribute('aria-invalid')).toBeNull();
  });
  it('양을 고르면 점수를 곱한다', () => {
    const sheet = openSheet();
    fireEvent.change(within(sheet).getByLabelText('음식 이름'), { target: { value: '케이크' } });
    fireEvent.click(within(sheet).getByRole('button', { name: /우유/ }));
    fireEvent.click(within(sheet).getByRole('button', { name: /설탕/ }));
    fireEvent.click(within(sheet).getByRole('button', { name: '2개' }));
    const expected = estimateManual(['dairy', 'sugar']).totalScore * 2;
    fireEvent.click(within(sheet).getByRole('button', { name: `기록 (+${expected}pt)` }));
    expect(store().logs[0]).toMatchObject({ totalScore: expected, portion: 2 });
  });
});
