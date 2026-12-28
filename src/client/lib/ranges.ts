/**
 * 사진으로 어림한 범위의 표기(2026-12-28 음식 사진). 칼로리는 늘 범위로 보이고, 목표나 초과는 말하지 않는다.
 * kcal은 10 단위, g은 1 단위로 반올림하고, 두 끝이 같으면 하나만 적는다. 예: "약 420~600kcal", "약 12g"
 * 확인할 테스트: tests/photoFlow.test.tsx
 */

import type { Range } from '../../shared/photo/reading.ts';

const number = (n: number) => n.toLocaleString('ko-KR');

export function rangeText(r: Range, unit: 'kcal' | 'g'): string {
  const step = unit === 'kcal' ? 10 : 1;
  const min = Math.round(r.min / step) * step;
  const max = Math.round(r.max / step) * step;
  return `약 ${min === max ? number(min) : `${number(min)}~${number(max)}`}${unit}`;
}
