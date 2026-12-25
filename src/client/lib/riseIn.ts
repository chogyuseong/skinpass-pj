/**
 * 목록 줄이 차례로 올라오는 움직임(index.css의 .rise-in)을 붙일지 정한다. 홈, 카페·외식, 스캔의 예시 목록이 함께 쓴다.
 * - 처음 8줄만 움직인다. 그 아래는 처음에 화면 밖이라 움직여도 보이지 않는다.
 * - 차단 모드(유제품 완전 차단)에서는 움직이지 않는다. 판정이 늦게 나타나지 않고 바로 보여야 한다.
 * 확인할 테스트: tests/motion.test.tsx
 */
import type { CSSProperties } from 'react';

export const RISE_ROWS = 8;

export function riseIn(order: number, strict: boolean): { className: string; style?: CSSProperties } {
  if (strict || order >= RISE_ROWS) return { className: '' };
  return { className: 'rise-in', style: { '--i': order } as CSSProperties };
}
