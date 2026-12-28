/**
 * 내가 피하는 것(프로필에서 고름, shared/engine/avoids.ts)의 알림. 바코드·검색 결과 창과 음식 사진 결과 창이 함께 쓴다.
 * - 찾으면: "피하는 것이 들어 있습니다: 견과류·땅콩(아몬드)". 직접 쓴 낱말은 찾은 말이 낱말과 같아 괄호를 붙이지 않는다.
 * - 사진 결과(guessed)는 어림이라 "피하는 것이 들어 있는 것으로 보입니다: …"로, 유제품 문장과 같은 세기로 말한다.
 * - 사진에서 사용자가 켜지 않은 재료에만 있으면(maybeTexts): "피하는 것이 들어 있을 수도 있습니다: …"
 * - 고른 것이 있는데 못 찾으면 작은 글로 "고른 것(…)은 찾지 못했습니다. 없다는 뜻이 아닙니다." 못 찾은 것을 "없음"이라고 적지 않는다.
 * - 고른 것이 없으면 아무것도 그리지 않는다.
 * 글은 배열로 받는다. 이어 붙이면 앞 글의 끝과 뒤 글의 앞이 붙어 다른 낱말로 걸린다(findAvoids가 글마다 따로 본다).
 * 색은 결과 창의 판정 색(lib/findings.ts의 FINDING_MARK)을 다시 쓴다.
 * 확인할 테스트: tests/avoidSettings.test.tsx, tests/photoFlow.test.tsx
 */

import { AVOID_PRESETS, findAvoids } from '../../../shared/engine/avoids.ts';
import { FINDING_MARK } from '../../lib/findings.ts';
import { useSkinPassStore } from '../../store/useSkinPassStore.ts';

const listOf = (found: readonly { label: string; terms: readonly string[] }[]) =>
  found.map((f) => (f.terms.length === 1 && f.terms[0] === f.label ? f.label : `${f.label}(${f.terms.join(', ')})`)).join(', ');

export function AvoidNotice({ texts, maybeTexts = [], guessed = false, className = '' }: { texts: readonly string[]; maybeTexts?: readonly string[]; guessed?: boolean; className?: string }) {
  const avoids = useSkinPassStore((s) => s.avoids);
  const chosen = [...AVOID_PRESETS.filter((p) => avoids.presets.includes(p.id)).map((p) => p.label), ...avoids.words];
  if (chosen.length === 0) return null;
  const found = findAvoids(texts, avoids);
  const maybe = findAvoids(maybeTexts, avoids).filter((m) => !found.some((f) => f.label === m.label));
  if (found.length === 0 && maybe.length === 0) {
    return <p className={`text-sm text-ink-secondary ${className}`}>고른 것({chosen.join(', ')})은 찾지 못했습니다. 없다는 뜻이 아닙니다.</p>;
  }
  return (
    <div className={`space-y-1 ${className}`}>
      {found.length > 0 && <p className={`font-semibold ${FINDING_MARK.high.text}`}>{guessed ? '피하는 것이 들어 있는 것으로 보입니다' : '피하는 것이 들어 있습니다'}: {listOf(found)}</p>}
      {maybe.length > 0 && <p className={`font-semibold ${FINDING_MARK.moderate.text}`}>피하는 것이 들어 있을 수도 있습니다: {listOf(maybe)}</p>}
    </div>
  );
}
