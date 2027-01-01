// @vitest-environment jsdom
// 등록되지 않은 음식 직접 기록(고객 불편 분석 8번): 들어 있던 것을 골라 어림 점수로 기록한다.
// 2027-01-01(QA-25)부터 "해당 없음"과 "잘 모르겠음"을 고를 수 있고, 아무것도 고르지 않으면 기록하지 않고 묻는다.
import { recordedOf } from '../src/client/lib/loadStatus.ts';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SkinLogView } from '../src/client/components/log/SkinLogView.tsx';
import { MANUAL_AXIS_POINTS, estimateManual } from '../src/client/lib/manualLog.ts';
import { restore, useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';
import { buildBackup, mergeBackup, parseBackup } from '../src/client/lib/backup.ts';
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
    // 들어 있던 것은 골라 둔다. 둘 다 비었을 때는 아래 QA-25 테스트가 본다.
    fireEvent.click(within(sheet).getByRole('button', { name: /설탕/ }));
    fireEvent.click(within(sheet).getByRole('button', { name: /^기록/ }));
    expect(within(sheet).getByRole('alert').textContent).toContain('이름');
    expect(store().logs).toEqual([]);
  });
  it('이름 오류를 입력 칸과 연결하고 입력 칸으로 포커스를 옮긴다(QA-09)', () => {
    const sheet = openSheet();
    const input = within(sheet).getByLabelText('음식 이름');
    expect(input.getAttribute('aria-invalid')).toBeNull();
    fireEvent.click(within(sheet).getByRole('button', { name: /설탕/ }));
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

// QA-25(2027-01-01): 아무것도 고르지 않고 기록하면 묻지 않고 0점으로 저장되어, 분석에서 적게 먹은 기록으로 셈이 될 수 있었다.
// "해당 없음"(0점)과 "잘 모르겠음"(분석에서 뺌)을 고르게 하고, 아무것도 안 고르면 이름 오류와 같은 방식으로 알린다.
describe('해당 없음과 잘 모르겠음(QA-25)', () => {
  const openSheet = () => {
    render(<SkinLogView />);
    fireEvent.click(screen.getByRole('button', { name: '직접 기록' }));
    const sheet = screen.getByRole('dialog', { name: '직접 기록' });
    fireEvent.change(within(sheet).getByLabelText('음식 이름'), { target: { value: '떡볶이' } });
    return sheet;
  };
  const pressed = (sheet: HTMLElement, name: RegExp) => within(sheet).getByRole('button', { name }).getAttribute('aria-pressed');

  it('아무것도 고르지 않으면 저장하지 않고, 오류를 고르는 칸과 연결하고 포커스를 옮긴다', () => {
    const sheet = openSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: /^기록/ }));
    expect(store().logs).toEqual([]);
    const alert = within(sheet).getByRole('alert');
    expect(alert.textContent).toContain('해당 없음');
    const focused = document.activeElement as HTMLElement;
    expect(within(sheet).getAllByRole('button').includes(focused)).toBe(true);
    expect(focused.getAttribute('aria-describedby')?.split(' ')).toContain(alert.id);
    fireEvent.click(within(sheet).getByRole('button', { name: /설탕/ }));
    expect(within(sheet).queryByRole('alert')).toBeNull();
  });
  it('이름도 고른 것도 없으면 이름 칸으로 포커스를 옮기고 두 오류를 함께 보인다', () => {
    render(<SkinLogView />);
    fireEvent.click(screen.getByRole('button', { name: '직접 기록' }));
    const sheet = screen.getByRole('dialog', { name: '직접 기록' });
    fireEvent.click(within(sheet).getByRole('button', { name: /^기록/ }));
    expect(within(sheet).getAllByRole('alert')).toHaveLength(2);
    expect(document.activeElement).toBe(within(sheet).getByLabelText('음식 이름'));
  });
  it('"해당 없음"은 네 항목과 함께 고를 수 없고, 0점으로 기록한다', () => {
    const sheet = openSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: /설탕/ }));
    fireEvent.click(within(sheet).getByRole('button', { name: /해당 없음/ }));
    expect(pressed(sheet, /설탕/)).toBe('false');
    expect(pressed(sheet, /해당 없음/)).toBe('true');
    fireEvent.click(within(sheet).getByRole('button', { name: /잘 모르겠음/ }));
    expect(pressed(sheet, /해당 없음/)).toBe('false');
    fireEvent.click(within(sheet).getByRole('button', { name: /해당 없음/ }));
    fireEvent.click(within(sheet).getByRole('button', { name: /^기록/ }));
    expect(store().logs).toHaveLength(1);
    expect(store().logs[0]).toMatchObject({ name: '떡볶이 (직접 기록)', totalScore: 0, axes: { dairy: 0, sugar: 0, carb: 0, fat: 0 } });
    expect(store().logs[0]!.unknown).toBeUndefined();
  });
  it('"잘 모르겠음"을 고른 뒤 네 항목을 누르면 풀린다', () => {
    const sheet = openSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: /잘 모르겠음/ }));
    fireEvent.click(within(sheet).getByRole('button', { name: /우유/ }));
    expect(pressed(sheet, /잘 모르겠음/)).toBe('false');
    expect(pressed(sheet, /우유/)).toBe('true');
  });
  it('"잘 모르겠음"은 모르는 기록으로 남기고, 목록에는 0 대신 "모름"으로 보이며 그날 합계에 더하지 않는다', () => {
    store().addLog({ name: '빵', axes: { dairy: 20, sugar: 0, carb: 0, fat: 0 }, totalScore: 20 });
    const sheet = openSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: /잘 모르겠음/ }));
    fireEvent.click(within(sheet).getByRole('button', { name: /^기록/ }));
    const saved = store().logs.find((l) => l.name === '떡볶이 (직접 기록)')!;
    expect(saved).toMatchObject({ unknown: true, totalScore: 0, axes: { dairy: 0, sugar: 0, carb: 0, fat: 0 } });
    const row = screen.getByRole('button', { name: '떡볶이 (직접 기록) 기록 삭제' }).closest('li')!;
    expect(row.textContent).toContain('모름');
    expect(row.textContent).not.toMatch(/(^|[^0-9])0([^0-9]|$)/);
    expect(screen.getByText('20pt')).toBeTruthy();
  });
});

// 오늘 기록이 모두 "잘 모르겠음"이면 합계 0은 모른다는 뜻이다. "한도까지 여유"는 먹어도 된다는 말로 읽힌다.
describe('모르는 기록과 오늘의 피부 부하(QA-25)', () => {
  const zero = { dairy: 0, sugar: 0, carb: 0, fat: 0 };
  const card = () => screen.getByRole('region', { name: '오늘의 피부 부하' });
  it('모르는 기록만 있으면 "여유"라고 하지 않고 항목별 막대도 그리지 않는다', () => {
    store().addLog({ name: '떡볶이 (직접 기록)', axes: zero, totalScore: 0, unknown: true });
    render(<SkinLogView />);
    expect(card().textContent).toContain('점수를 모름');
    expect(card().textContent).not.toContain('여유');
    expect(within(card()).getByRole('img', { name: '오늘 피부 부하 점수를 모름' })).toBeTruthy();
    expect(card().textContent).toContain('점수를 모르는 기록 1개는 넣지 않았습니다');
    expect(screen.queryByRole('list', { name: '오늘 항목별 부하' })).toBeNull();
  });
  it('아는 기록과 섞이면 아는 것으로 상태를 정하고, 몇 개가 빠졌는지 적는다', () => {
    store().addLog({ name: '빵', axes: { ...zero, dairy: 20 }, totalScore: 20 });
    store().addLog({ name: '떡볶이 (직접 기록)', axes: zero, totalScore: 0, unknown: true });
    render(<SkinLogView />);
    expect(card().textContent).toContain('한도까지 여유');
    expect(card().textContent).toContain('점수를 모르는 기록 1개는 넣지 않았습니다');
  });
  it('"해당 없음"으로 남긴 0점 기록은 아는 기록이다', () => {
    expect([recordedOf([]), recordedOf([{}]), recordedOf([{ unknown: true }]), recordedOf([{ unknown: true }, {}])]).toEqual([false, true, 'unknown', true]);
  });
});

describe('모르는 기록 저장과 백업(QA-25)', () => {
  const base = { id: 'a1', name: '떡 (직접 기록)', consumedAt: new Date().toISOString(), totalScore: 0, axes: { dairy: 0, sugar: 0, carb: 0, fat: 0 } };
  it('저장소에서 다시 읽어도 모르는 기록 표시가 남고, 표시가 없는 예전 기록은 그대로다', () => {
    const logs = restore({ logs: [{ ...base, unknown: true }, { ...base, id: 'a2' }] }).logs;
    expect(logs[0]).toEqual({ ...base, unknown: true });
    expect(logs[1]).toEqual({ ...base, id: 'a2' });
    expect('unknown' in logs[1]!).toBe(false);
  });
  it('표시 값이 이상하면 그 값만 버리고 기록은 살린다', () => {
    const logs = restore({ logs: [{ ...base, unknown: 'yes' }, { ...base, id: 'a3', unknown: false }] }).logs;
    expect(logs).toEqual([base, { ...base, id: 'a3' }]);
  });
  it('백업 내보내기·가져오기·합치기를 거쳐도 남는다', () => {
    const data = restore({ logs: [{ ...base, unknown: true }] });
    const parsed = parseBackup(buildBackup(data))!;
    expect(parsed.logs[0]).toEqual({ ...base, unknown: true });
    expect(mergeBackup(restore({}), parsed).logs[0]).toEqual({ ...base, unknown: true });
  });
  it('먹은 시각을 바꾸거나 지웠다 되돌려도 남는다', () => {
    useSkinPassStore.setState({ logs: [{ ...base, unknown: true }] });
    const earlier = new Date(Date.now() - 3_600_000).toISOString();
    expect(store().setLogTime('a1', earlier)).toBe(true);
    expect(store().logs[0]).toMatchObject({ unknown: true, consumedAt: earlier });
    store().removeLog('a1');
    store().toast?.undo?.();
    expect(store().logs[0]).toMatchObject({ unknown: true });
  });
});
