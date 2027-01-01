/**
 * 결과 창 판정 상자의 이유 한 줄. 2026-12-25에는 등급 바로 아래에 두었고, 2026-12-28부터는 등급 대신 이 문장이 판정 상자의 큰 글자다.
 * 목록의 짧은 표시(lib/findings.ts)와 기준이 같다.
 * 기준은 항목 막대의 말(lib/format.ts의 axisLevel)과 같다: 상한(AXIS_LIMITS)의 0.7 이상이 "많음", 0.4 이상이 "보통".
 * - "많음"이 있으면 그 항목들: "유제품, 당류가 많습니다"
 * - 없고 "보통"이 있으면: "당류가 보통으로 들어 있습니다"
 * - 모두 아니면: "많이 든 항목을 찾지 못했습니다"
 * 원재료 위치(matches)가 있으면 두 가지를 가린다(QA-18, QA-19, 2027-01-01. 점수와 기준은 그대로, lib/findings.ts와 같은 함수):
 * - 흰쌀·밀가루가 앞 3개 밖에만 있으면 "많음/보통"에 넣지 않고, 다른 것이 없을 때 "흰쌀·밀가루가 들어 있습니다"라고 한다.
 * - 기름·지방이 0점이고 앞 3개에 기름이 있으면, 다른 것이 없을 때 "기름이 앞쪽에 있습니다(대두유)"라고 사실만 말한다.
 * 유제품 차단 모드에서는 쓰지 않는다. "유제품을 찾지 못했다"처럼 우유가 없다는 말로 읽힐 수 있어서다(ResultDrawer.tsx).
 * 차단 모드의 판정 아래에는 유제품을 뺀 세 항목만 말하는 otherAxesLine을 쓴다. 우유 판정과 겹치지 않게 "유제품"이라는 말을 넣지 않는다.
 * 확인할 테스트: tests/reason.test.ts, tests/explain.test.tsx
 */

import { AXIS_LIMITS } from '../../shared/engine/skinLoadEngine.ts';
import { AXIS_KEYS, AXIS_LABEL, type AxisKey, type SkinLoadResult } from '../../shared/types/domain.ts';
import { carbOnlyLater, frontFatNames, type Matches } from './findings.ts';

// 한글 마지막 글자에 받침이 있으면 "이", 없으면 "가".
function subject(word: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  const batchim = code >= 0 && code <= 11171 && code % 28 !== 0;
  return `${word}${batchim ? '이' : '가'}`;
}

const names = (keys: readonly AxisKey[]) => subject(keys.map((k) => AXIS_LABEL[k]).join(', '));

type Input = Pick<SkinLoadResult, 'axes'> & { matches?: Matches };

/** 항목을 많음, 보통, 사실만 말할 것으로 나눈다. 뒤쪽에만 있는 흰쌀·밀가루와 점수 없는 앞쪽 기름은 facts로 간다. */
function sort(result: Input, keys: readonly AxisKey[]) {
  const later = carbOnlyLater(result.axes, result.matches);
  const oils = frontFatNames(result.axes, result.matches);
  const scored = keys.filter((k) => !(later && k === 'carb'));
  const ratio = (k: AxisKey) => result.axes[k] / AXIS_LIMITS[k];
  const facts: { key: AxisKey; text: string }[] = [];
  if (later && keys.includes('carb')) facts.push({ key: 'carb', text: `${names(['carb'])} 들어 있습니다` });
  if (oils.length > 0 && keys.includes('fat')) facts.push({ key: 'fat', text: `기름이 앞쪽에 있습니다(${oils.join(', ')})` });
  return { many: scored.filter((k) => ratio(k) >= 0.7), some: scored.filter((k) => ratio(k) >= 0.4), facts };
}

export function reasonLine(result: Input): string {
  const { many, some, facts } = sort(result, AXIS_KEYS);
  if (many.length > 0) return `${names(many)} 많습니다`;
  if (some.length > 0) return `${names(some)} 보통으로 들어 있습니다`;
  if (facts.length > 0) return facts.map((f) => f.text).join('. ');
  return '많이 든 항목을 찾지 못했습니다';
}

/**
 * 큰 문장이 말한 항목의 근거가 된 원재료: "버터, 탈지분유, 설탕 외 1개". 근거가 원재료가 아니라 영양성분표이면 null.
 * 문장만 보고는 왜 그런지 알려면 아래 막대까지 내려가야 했다(2026-12-31 점검). 차단 모드에서는 쓰지 않는다(판정 이유를 따로 보인다).
 * 큰 문장이 뒤쪽 흰쌀·밀가루를 말하면 그 원재료를 적는다. 앞쪽 기름은 문장에 이름이 있어 되풀이하지 않는다.
 */
export function evidenceLine(result: Pick<SkinLoadResult, 'axes' | 'matches'>, max = 3): string | null {
  const { many, some, facts } = sort(result, AXIS_KEYS);
  const named = many.length > 0 ? many : some.length > 0 ? some : facts.filter((f) => f.key === 'carb').map((f) => f.key);
  // 유제품은 조금만 들어도 넣는다. 빼면 원재료 목록만 본 사람이 유제품이 없다고 여긴다.
  const keys = AXIS_KEYS.filter((k) => named.includes(k) || (k === 'dairy' && result.axes.dairy > 0));
  const terms = [...new Set(keys.flatMap((k) => result.matches.filter((m) => m.axis === k).map((m) => m.term.replace(/^알레르기 표시: (.+)$/, '$1(알레르기 표시)'))))];
  if (terms.length === 0) return null;
  return terms.slice(0, max).join(', ') + (terms.length > max ? ` 외 ${terms.length - max}개` : '');
}

const OTHERS = AXIS_KEYS.filter((k) => k !== 'dairy');

/**
 * 유제품을 뺀 세 항목의 한 줄: "당류가 많습니다", "당류가 보통으로 들어 있습니다", "당류, 흰쌀·밀가루, 기름·지방에서 많이 든 것을 찾지 못했습니다"
 * 2027-01-01(QA-18)까지 마지막 문장은 "…은 많지 않습니다"였다. 0점은 모른다는 뜻일 수 있어(모르는 기름은 0점) 단정하지 않는다.
 * 뒤쪽 흰쌀·밀가루나 앞쪽 기름이 있으면 그 항목은 빼고 말한 뒤 사실을 붙인다: "당류, 흰쌀·밀가루에서 많이 든 것을 찾지 못했습니다. 기름이 앞쪽에 있습니다(대두유)"
 * none: 많은 것도 보통인 것도 없을 때의 문장. 사진 결과는 다른 문장을 넘긴다(PhotoResultSheet.tsx). 사진 결과에는 원재료 위치가 없어 사실을 붙이지 않는다.
 */
export function otherAxesLine(result: Input, none?: string): string {
  const { many, some, facts } = sort(result, OTHERS);
  if (many.length > 0) return `${names(many)} 많습니다`;
  if (some.length > 0) return `${names(some)} 보통으로 들어 있습니다`;
  if (facts.length === 0) return none ?? `${OTHERS.map((k) => AXIS_LABEL[k]).join(', ')}에서 많이 든 것을 찾지 못했습니다`;
  const rest = OTHERS.filter((k) => !facts.some((f) => f.key === k));
  return [`${rest.map((k) => AXIS_LABEL[k]).join(', ')}에서 많이 든 것을 찾지 못했습니다`, ...facts.map((f) => f.text)].join('. ');
}
