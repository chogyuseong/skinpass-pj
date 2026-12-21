/**
 * 등급을 보여주는 작은 표시. 색만으로 구분하지 않도록 등급 이름을 함께 적는다.
 * 목록에서는 숫자를 보이지 않는다. 배점에 출처가 없어 숫자가 측정값처럼 읽히지 않게 하려는 것이다(docs/scoring-rationale.md).
 * 숫자는 결과 창의 "점수 자세히 보기"를 펼쳤을 때만 보인다.
 *
 * 모양은 결과 창의 판정 상자와 같다: 채운 바탕 없이 흰 바탕 + 1px 등급 테두리 + 등급 색 글자(식품 포장지의 알레르기 표시 상자).
 * 바탕을 칠하면 목록 전체가 알록달록해져 등급이 오히려 눈에 덜 띄었다(2026-12-17). 등급을 모를 때는 회색 테두리(NEUTRAL_MARK)다.
 */

import type { Product, SkinLoadResult, SkinProfile, VerdictGrade } from '../../../shared/types/domain.ts';
import { GRADE, NEUTRAL_MARK } from '../../lib/format.ts';

// 등급 표시 한 칸의 모양. 글자색과 테두리색만 바뀐다.
function Mark({ label, text, line }: { label: string; text: string; line: string }) {
  return <span className={`inline-flex shrink-0 items-center rounded-[var(--radius-chip)] border bg-surface px-2 py-1 text-xs font-semibold ${text} ${line}`}>{label}</span>;
}

// 목록에서는 바코드로 찾은 것이 아니므로, 차단 모드에서 차단 대상이 아닌 상품은 모두 확인되지 않음으로 보여준다.
// 원재료가 비어 채점할 수 없어도(result가 null) 사람이 확인한 우유 있음은 차단으로 보여준다. 확인할 테스트: tests/client.test.tsx의 "원재료가 빈 우유 있음".
export function ResultPill({ result, product, profile }: { result: SkinLoadResult | null; product: Product; profile: SkinProfile }) {
  if (!result && profile.strictDairyFree && product.milkOnLabel === true) return <Mark {...GRADE.DAIRY_BLOCKED} />;
  return result
    ? <ScorePill grade={result.grade} unverified={profile.strictDairyFree && result.grade !== 'DAIRY_BLOCKED'} />
    : <Mark label="정보 부족" {...NEUTRAL_MARK} />;
}

export function ScorePill({ grade, unverified = false }: { grade: VerdictGrade; unverified?: boolean }) {
  return unverified ? <Mark label="확인되지 않음" {...NEUTRAL_MARK} /> : <Mark {...GRADE[grade]} />;
}
