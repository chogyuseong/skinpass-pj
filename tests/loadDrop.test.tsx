// @vitest-environment jsdom
// 홈의 물방울(2026-12-25 살아 움직이는 화면): 오늘 부하만큼 차오르고, 기록하면 방울이 떨어진다.
// 되돌리거나 지우면 방울 없이 조용히 내려가고, 날짜가 바뀌거나 처음 그릴 때도 방울이 떨어지지 않는다.
// 함께 볼 코드: src/client/lib/dropLevel.ts, src/client/components/ui/LoadDrop.tsx
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LoadDrop } from '../src/client/components/ui/LoadDrop.tsx';
import { dropLevel } from '../src/client/lib/dropLevel.ts';

afterEach(cleanup);

describe('물방울의 높이', () => {
  it('0은 비어 있고, 조금이라도 있으면 보일 만큼 차고, 한도를 넘어도 넘치지 않는다', () => {
    expect(dropLevel(0, 100)).toBe(0);
    expect(dropLevel(1, 100)).toBe(0.08);
    expect(dropLevel(50, 100)).toBe(0.5);
    expect(dropLevel(100, 100)).toBe(1);
    expect(dropLevel(300, 100)).toBe(1);
  });
  it('이상한 값에도 0~1 밖으로 나가지 않는다', () => {
    expect(dropLevel(-5, 100)).toBe(0);
    expect(dropLevel(10, 0)).toBe(1);
    expect(dropLevel(Number.NaN, 100)).toBe(0);
  });
});

describe('물방울', () => {
  const drop = () => screen.getByRole('img');
  it('이름으로 오늘 상태를 알린다', () => {
    render(<LoadDrop load={30} budget={100} dayKey="2026-12-25" />);
    expect(screen.getByRole('img', { name: '오늘 피부 부하 한도까지 여유' })).toBeTruthy();
  });
  it('처음 그릴 때는 방울이 떨어지지 않는다', () => {
    render(<LoadDrop load={30} budget={100} dayKey="2026-12-25" />);
    expect(drop().getAttribute('data-drip')).toBe('false');
  });
  it('부하가 늘면 방울이 떨어지고, 줄면(되돌리기) 떨어지지 않는다', () => {
    const { rerender } = render(<LoadDrop load={0} budget={100} dayKey="2026-12-25" />);
    rerender(<LoadDrop load={20} budget={100} dayKey="2026-12-25" />);
    expect(drop().getAttribute('data-drip')).toBe('true');
    rerender(<LoadDrop load={0} budget={100} dayKey="2026-12-25" />);
    expect(drop().getAttribute('data-drip')).toBe('false');
  });
  it('날짜가 바뀌면 떨어지지 않는다(부하가 달라져도)', () => {
    const { rerender } = render(<LoadDrop load={10} budget={100} dayKey="2026-12-25" />);
    rerender(<LoadDrop load={40} budget={100} dayKey="2026-12-26" />);
    expect(drop().getAttribute('data-drip')).toBe('false');
  });
  it('같은 부하로 다시 그려도 방울 상태가 바뀌지 않는다', () => {
    const { rerender } = render(<LoadDrop load={0} budget={100} dayKey="2026-12-25" />);
    rerender(<LoadDrop load={20} budget={100} dayKey="2026-12-25" />);
    rerender(<LoadDrop load={20} budget={100} dayKey="2026-12-25" />);
    expect(drop().getAttribute('data-drip')).toBe('true');
  });
  it('한도를 넘으면 묵직해진다', () => {
    const { rerender } = render(<LoadDrop load={100} budget={100} dayKey="2026-12-25" />);
    expect(drop().getAttribute('data-heavy')).toBe('false');
    rerender(<LoadDrop load={101} budget={100} dayKey="2026-12-25" />);
    expect(drop().getAttribute('data-heavy')).toBe('true');
    expect(screen.getByRole('img', { name: '오늘 피부 부하 한도를 넘음' })).toBeTruthy();
  });
  it('얼굴이나 글자를 그리지 않는다(그림은 모두 화면 읽기에서 숨긴다)', () => {
    render(<LoadDrop load={50} budget={100} dayKey="2026-12-25" />);
    expect(drop().textContent).toBe('');
    expect(drop().querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });
});
