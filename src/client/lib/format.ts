/**
 * 화면에 쓰는 이름, 색, 날짜 표기. 등급의 문구와 색은 GRADE에서 바꾼다.
 * Tailwind가 클래스를 찾을 수 있도록 색 클래스는 'text-clean'처럼 완성된 글자로 적는다(조립하지 않는다).
 */

import type { AxisKey, SkinStatus, VerdictGrade } from '../../shared/types/domain.ts';

// 화면에는 세 단계(부담 낮음·보통·부담 높음)로만 보인다. 배점에 출처가 없어(docs/scoring-rationale.md) 주의와 부담 높음을 나눠 보이지 않는다.
// 엔진의 네 등급(CLEAN·MODERATE·CAUTION·HIGH_LOAD)은 그대로 두고 이름과 색만 합친다.
// 판정은 식품 포장지의 알레르기 표시 상자처럼 채운 바탕 없이 보인다: 흰 바탕 + 1px 테두리(line) + 등급 색 글자(text).
// 그래서 채운 바탕(tint)은 두지 않는다(2026-12-17). 색 토큰은 index.css의 --color-*.
export const GRADE: Record<VerdictGrade, { label: string; summary: string; text: string; line: string }> = {
  CLEAN: { label: '부담 낮음', summary: '피부 부담이 적은 편입니다', text: 'text-clean', line: 'border-clean-line' },
  MODERATE: { label: '보통', summary: '오늘 다른 간식은 가볍게 드세요', text: 'text-moderate', line: 'border-moderate-line' },
  CAUTION: { label: '부담 높음', summary: '피부 부담 요인이 여러 개 있습니다', text: 'text-high', line: 'border-high-line' },
  HIGH_LOAD: { label: '부담 높음', summary: '대체품을 먼저 확인해 보세요', text: 'text-high', line: 'border-high-line' },
  DAIRY_BLOCKED: { label: '유제품 차단', summary: '유제품 차단 설정에 해당합니다', text: 'text-high', line: 'border-high-line' },
};

// 등급을 정할 수 없을 때(확인되지 않음·정보 부족)의 표시. 등급 색 대신 회색 테두리와 보조 글자색을 쓴다.
export const NEUTRAL_MARK = { text: 'text-ink-secondary', line: 'border-hairline' } as const;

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
