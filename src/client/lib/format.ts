/**
 * 화면에 쓰는 이름, 색, 날짜 표기. 판정 표시의 문구와 색은 DAIRY_BLOCKED_MARK, CLEAN_MARK, lib/findings.ts의 FINDING_MARK에서 바꾼다.
 * Tailwind가 클래스를 찾을 수 있도록 색 클래스는 'text-clean'처럼 완성된 글자로 적는다(조립하지 않는다).
 */

import type { SkinStatus } from '../../shared/types/domain.ts';

// 2026-12-28까지는 엔진의 등급(CLEAN·MODERATE·CAUTION·HIGH_LOAD)을 세 단계 이름(부담 낮음·보통·부담 높음)으로 보였다.
// "부담 낮음"이 건강한 식품이라는 말로 읽혀, 이제는 등급 이름 대신 많이 든 성분(lib/findings.ts)을 보인다. 엔진의 등급은 그대로다.
// 판정은 식품 포장지의 알레르기 표시 상자처럼 채운 바탕 없이 보인다: 흰 바탕 + 1px 테두리(line) + 색 글자(text).
// 그래서 채운 바탕(tint)은 두지 않는다(2026-12-17). 색 토큰은 index.css의 --color-*.
export const DAIRY_BLOCKED_MARK = { label: '유제품 차단', summary: '유제품 차단 설정에 해당합니다', text: 'text-high', line: 'border-high-line' } as const;
// 초록은 포장지로 확인한 "우유 표시 없음"(차단 모드의 결과 창)에만 쓴다.
export const CLEAN_MARK = { text: 'text-clean', line: 'border-clean-line' } as const;

// 등급을 정할 수 없을 때(확인되지 않음·정보 부족)의 표시. 등급 색 대신 회색 테두리와 보조 글자색을 쓴다.
export const NEUTRAL_MARK = { text: 'text-ink-secondary', line: 'border-hairline' } as const;

// 축 이름은 분석 문구와 같은 말을 쓰도록 shared/types/domain.ts에서 정한다.
export { AXIS_LABEL } from '../../shared/types/domain.ts';

/**
 * 한 항목이 상한의 얼마나 되는지를 말과 막대 색으로. 숫자는 결과 창의 "점수 자세히 보기"에만 보인다.
 * 0점은 들어 있지 않다는 뜻이 아니다(당류는 5g보다 적으면 0점). 그래서 zero로 까닭을 받는다(2026-12-31).
 * - some: 원재료나 영양성분표에서 찾았지만 적어서 0점 → "적음"
 * - none: 0g 표시나 포장지 확인처럼 없다는 근거가 있음 → "없음"
 * - unknown: 못 찾음 → "찾지 못함"
 * note는 원재료 위치로 정한 사실이다(QA-18, QA-19, 2027-01-01. 점수와 0.7·0.4 기준은 그대로, lib/findings.ts의 carbOnlyLater·frontFatNames):
 * - later: 앞 3개 밖에만 있음 → 점수와 상관없이 "들어 있음". 양을 모르니 빨강·주황 대신 회색 막대(길이는 점수 그대로).
 * - front: 0점이지만 앞 3개에 기름이 있음 → "앞쪽에 있음". 점수를 주지 않아 막대는 비운다(원재료 단추의 설명이 그 까닭을 말한다).
 */
export type ZeroReason = 'some' | 'none' | 'unknown';
export type AxisNote = 'later' | 'front';
export function axisLevel(ratio: number, zero: ZeroReason = 'unknown', note?: AxisNote): { label: string; bar: string } {
  if (note === 'later' && ratio > 0) return { label: '들어 있음', bar: 'bg-ink-muted' };
  if (note === 'front' && ratio <= 0) return { label: '앞쪽에 있음', bar: '' };
  if (ratio <= 0) return { label: { some: '적음', none: '없음', unknown: '찾지 못함' }[zero], bar: zero === 'some' ? 'bg-moderate' : '' };
  if (ratio < 0.4) return { label: '적음', bar: 'bg-moderate' };
  if (ratio < 0.7) return { label: '보통', bar: 'bg-caution' };
  return { label: '많음', bar: 'bg-high' };
}

export const STATUS_LABEL: Record<SkinStatus, string> = { CLEAR: '맑음', OILY_CONGESTED: '유분·좁쌀', INFLAMED_ACNE: '화농성', REDNESS: '홍조' };

export function dayKey(value: string | Date): string {
  const d = new Date(value);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function dayLabel(key: string, now = new Date()): string {
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (key === dayKey(now)) return '오늘';
  if (key === dayKey(yesterday)) return '어제';
  const [, month, day] = key.split('-');
  return `${Number(month)}월 ${Number(day)}일`;
}

export const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });
