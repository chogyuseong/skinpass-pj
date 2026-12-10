/**
 * 등급을 보여주는 작은 표시. 색만으로 구분하지 않도록 등급 이름을 함께 적는다.
 * 목록에서는 숫자를 보이지 않는다. 배점에 출처가 없어 숫자가 측정값처럼 읽히지 않게 하려는 것이다(docs/scoring-rationale.md).
 * 숫자는 결과 창을 열었을 때만 보인다.
 */

import type { Product, SkinLoadResult, SkinProfile, VerdictGrade } from '../../../shared/types/domain.ts';
import { GRADE } from '../../lib/format.ts';

// 목록에서는 바코드로 찾은 것이 아니므로, 차단 모드에서 차단 대상이 아닌 상품은 모두 확인되지 않음으로 보여준다.
// 원재료가 비어 채점할 수 없어도(result가 null) 사람이 확인한 우유 있음은 차단으로 보여준다. 확인할 테스트: tests/client.test.tsx의 "원재료가 빈 우유 있음".
export function ResultPill({ result, product, profile }: { result: SkinLoadResult | null; product: Product; profile: SkinProfile }) {
  if (!result && profile.strictDairyFree && product.milkOnLabel === true) {
    return <span className={`shrink-0 rounded-[var(--radius-chip)] px-2 py-1 text-xs font-medium ${GRADE.DAIRY_BLOCKED.tint}`}>{GRADE.DAIRY_BLOCKED.label}</span>;
  }
  return result
    ? <ScorePill grade={result.grade} unverified={profile.strictDairyFree && result.grade !== 'DAIRY_BLOCKED'} />
    : <span className="shrink-0 rounded-[var(--radius-chip)] bg-canvas px-2 py-1 text-xs font-medium">정보 부족</span>;
}

export function ScorePill({ grade, unverified = false }: { grade: VerdictGrade; unverified?: boolean }) {
  const g = unverified ? { label: '확인되지 않음', tint: 'bg-canvas', bg: 'bg-ink-muted' } : GRADE[grade];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-chip)] px-2 py-1 text-xs font-semibold ${g.tint}`}>
      <span className={`size-2 rounded-full ${g.bg}`} aria-hidden="true" />
      {g.label}
    </span>
  );
}
