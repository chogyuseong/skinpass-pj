/**
 * 내가 피하는 것(프로필에서 고름, shared/engine/avoids.ts)의 알림. 바코드·검색 결과 창과 음식 사진 결과 창이 함께 쓴다.
 * - 찾으면: "피하는 것이 들어 있습니다: 견과류·땅콩(아몬드)". 직접 쓴 낱말은 찾은 말이 낱말과 같아 괄호를 붙이지 않는다.
 * - 사진 결과(guessed)는 어림이라 "피하는 것이 들어 있는 것으로 보입니다: …"로, 유제품 문장과 같은 세기로 말한다.
 * - 사진에서 사용자가 켜지 않은 재료에만 있으면(maybeTexts): "피하는 것이 들어 있을 수도 있습니다: …"
 *   바코드·검색 결과 창은 "같은 시설에서 제조", "혼입 가능" 같은 교차오염 안내를 maybeTexts로 넘긴다(labelTexts, 2027-01-01 QA-17).
 *   안내에만 있는 재료를 "들어 있습니다"라고 단정하지 않는다.
 * - 고른 것이 있는데 못 찾으면 작은 글로 "고른 것(…)은 찾지 못했습니다. 없다는 뜻이 아닙니다." 못 찾은 것을 "없음"이라고 적지 않는다.
 * - 찾은 것과 못 찾은 것이 섞이면 못 찾은 것도 작은 글로 함께 적는다: "달걀은 찾지 못했습니다. 없다는 뜻이 아닙니다."
 *   전에는 하나라도 찾으면 못 찾은 것을 말하지 않아, 게를 확인했는지 알 수 없었다(QA-17). "들어 있을 수도" 쪽에 나온 것은 못 찾은 것에 넣지 않는다.
 * - 고른 것이 없으면 아무것도 그리지 않는다.
 * 글은 배열로 받는다. 이어 붙이면 앞 글의 끝과 뒤 글의 앞이 붙어 다른 낱말로 걸린다(findAvoids가 글마다 따로 본다).
 * 색은 결과 창의 판정 색(lib/findings.ts의 FINDING_MARK)을 다시 쓴다.
 * 확인할 테스트: tests/avoidSettings.test.tsx, tests/photoFlow.test.tsx
 */

import { AVOID_PRESETS, findAvoids } from '../../../shared/engine/avoids.ts';
import { normalizeText } from '../../../shared/engine/dairyTaxonomy.ts';
import { isolateCrossContamination } from '../../../shared/engine/skinLoadEngine.ts';
import type { ExtractedFoodPayload } from '../../../shared/types/domain.ts';
import { FINDING_MARK } from '../../lib/findings.ts';
import { useSkinPassStore } from '../../store/useSkinPassStore.ts';

const listOf = (found: readonly { label: string; terms: readonly string[] }[]) =>
  found.map((f) => (f.terms.length === 1 && f.terms[0] === f.label ? f.label : `${f.label}(${f.terms.join(', ')})`)).join(', ');

// 한글 마지막 글자에 받침이 있으면 "은", 없으면 "는". 한글이 아니면 둘 다 적는다.
function topic(word: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return `${word}은(는)`;
  return `${word}${code % 28 !== 0 ? '은' : '는'}`;
}

/**
 * 상품 정보에서 찾을 글(texts)과 "들어 있을 수도 있는" 글(maybeTexts)을 나눈다.
 * 교차오염 안내의 범위는 점수 엔진과 같은 함수(isolateCrossContamination)로 정한다. 교차오염 칸에 "함유" 같은 함유 표시가 잘못 들어왔으면
 * 엔진처럼 그 나머지는 함유 표시로 본다. 원재료 배열의 조각이 원문의 안내문 안에 들어 있으면("잣", "게를 사용한 제품과…") 안내문으로 본다.
 */
export function labelTexts(payload: Pick<ExtractedFoodPayload, 'productName' | 'rawIngredientsText' | 'ingredients' | 'allergyStatement' | 'crossContaminationText'>): { texts: string[]; maybeTexts: string[] } {
  const split = (text: string, scope?: 'crossField') => isolateCrossContamination(normalizeText(text), scope);
  const raw = split(payload.rawIngredientsText);
  const allergy = split(payload.allergyStatement);
  const cross = split(payload.crossContaminationText, 'crossField');
  const declared = /함유|포함|원재료|contains/.test(cross.clean);
  const notices = [raw.cross, allergy.cross, cross.cross, ...(declared ? [] : [cross.clean])].filter(Boolean);
  // 원재료 배열이 원문을 쉼표로 나눈 것이면 원문의 안내문 조각이 따로 들어 있다. 원문의 안내문 안에 든 조각만 뺀다(원문의 나머지에 같은 재료가 있으면 raw.clean이 찾는다).
  const items = payload.ingredients.map((item) => split(item));
  const kept = items.filter((item) => item.clean && !(raw.cross && raw.cross.includes(item.clean)));
  return {
    texts: [payload.productName, raw.clean, ...kept.map((i) => i.clean), allergy.clean, ...(declared ? [cross.clean] : [])].filter(Boolean),
    maybeTexts: [...notices, ...items.map((i) => i.cross)].filter(Boolean),
  };
}

export function AvoidNotice({ texts, maybeTexts = [], guessed = false, className = '' }: { texts: readonly string[]; maybeTexts?: readonly string[]; guessed?: boolean; className?: string }) {
  const avoids = useSkinPassStore((s) => s.avoids);
  const chosen = [...AVOID_PRESETS.filter((p) => avoids.presets.includes(p.id)).map((p) => p.label), ...avoids.words];
  if (chosen.length === 0) return null;
  const found = findAvoids(texts, avoids);
  const maybe = findAvoids(maybeTexts, avoids).filter((m) => !found.some((f) => f.label === m.label));
  if (found.length === 0 && maybe.length === 0) {
    return <p className={`text-sm text-ink-secondary ${className}`}>고른 것({chosen.join(', ')})은 찾지 못했습니다. 없다는 뜻이 아닙니다.</p>;
  }
  const missing = chosen.filter((label) => ![...found, ...maybe].some((f) => f.label === label));
  return (
    <div className={`space-y-1 ${className}`}>
      {found.length > 0 && <p className={`font-semibold ${FINDING_MARK.high.text}`}>{guessed ? '피하는 것이 들어 있는 것으로 보입니다' : '피하는 것이 들어 있습니다'}: {listOf(found)}</p>}
      {maybe.length > 0 && <p className={`font-semibold ${FINDING_MARK.moderate.text}`}>피하는 것이 들어 있을 수도 있습니다: {listOf(maybe)}</p>}
      {missing.length > 0 && <p className="text-sm text-ink-secondary">{topic(missing.join(', '))} 찾지 못했습니다. 없다는 뜻이 아닙니다.</p>}
    </div>
  );
}
