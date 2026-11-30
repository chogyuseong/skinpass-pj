/**
 * 점수와 등급을 보여주는 작은 표시. 색만으로 구분하지 않도록 등급 이름을 함께 적는다.
 */

import type { SkinLoadResult, VerdictGrade } from '../../../shared/types/domain.ts';
import { GRADE } from '../../lib/format.ts';

export function ResultPill({ result }: { result: SkinLoadResult | null }) {
  return result
    ? <ScorePill score={result.totalScore} grade={result.grade} />
    : <span className="shrink-0 bg-canvas px-2 py-1 text-xs font-medium">정보 부족</span>;
}

export function ScorePill({ score, grade, unverified = false }: { score: number; grade: VerdictGrade; unverified?: boolean }) {
  const g = unverified ? { label: '우유 미확인', tint: 'bg-canvas', bg: 'bg-ink-muted' } : GRADE[grade];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 px-2 py-1 text-sm font-semibold ${g.tint}`}>
      <span className={`size-2 ${g.bg}`} aria-hidden="true" />
      {score}
      <span className="text-xs font-medium">{g.label}</span>
    </span>
  );
}
