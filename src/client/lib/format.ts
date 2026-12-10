/**
 * 화면에 쓰는 이름, 색, 날짜 표기. 등급의 문구와 색은 GRADE에서 바꾼다.
 * Tailwind가 클래스를 찾을 수 있도록 색 클래스는 'text-clean'처럼 완성된 글자로 적는다(조립하지 않는다).
 */

import type { AxisKey, SkinStatus, VerdictGrade } from '../../shared/types/domain.ts';

// 화면에는 세 단계(부담 낮음·보통·부담 높음)로만 보인다. 배점에 출처가 없어(docs/scoring-rationale.md) 주의와 부담 높음을 나눠 보이지 않는다.
// 엔진의 네 등급(CLEAN·MODERATE·CAUTION·HIGH_LOAD)은 그대로 두고 이름과 색만 합친다.
// line은 결과 화면의 등급 표시 테두리(시안의 passBorder 등). 색 토큰은 index.css의 --color-*-line.
export const GRADE: Record<VerdictGrade, { label: string; summary: string; text: string; bg: string; tint: string; line: string }> = {
  CLEAN: { label: '부담 낮음', summary: '피부 부담이 적은 편입니다', text: 'text-clean', bg: 'bg-clean', tint: 'bg-clean-tint', line: 'border-clean-line' },
  MODERATE: { label: '보통', summary: '오늘 다른 간식은 가볍게 드세요', text: 'text-moderate', bg: 'bg-moderate', tint: 'bg-moderate-tint', line: 'border-moderate-line' },
  CAUTION: { label: '부담 높음', summary: '피부 부담 요인이 여러 개 있습니다', text: 'text-high', bg: 'bg-high', tint: 'bg-high-tint', line: 'border-high-line' },
  HIGH_LOAD: { label: '부담 높음', summary: '대체품을 먼저 확인해 보세요', text: 'text-high', bg: 'bg-high', tint: 'bg-high-tint', line: 'border-high-line' },
  DAIRY_BLOCKED: { label: '유제품 차단', summary: '유제품 차단 설정에 해당합니다', text: 'text-high', bg: 'bg-high', tint: 'bg-high-tint', line: 'border-high-line' },
};

export const AXIS_LABEL: Record<AxisKey, string> = { dairy: '유제품', sugar: '정제당', carb: '정제탄수', fat: '산화지방' };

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
