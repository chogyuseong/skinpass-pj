/**
 * 결과 창 판정 상자의 이유 한 줄. 2026-12-25에는 등급 바로 아래에 두었고, 2026-12-28부터는 등급 대신 이 문장이 판정 상자의 큰 글자다.
 * 목록의 짧은 표시(lib/findings.ts)와 기준이 같다.
 * 기준은 항목 막대의 말(lib/format.ts의 axisLevel)과 같다: 상한(AXIS_LIMITS)의 0.7 이상이 "많음", 0.4 이상이 "보통".
 * - "많음"이 있으면 그 항목들: "유제품, 당류가 많습니다"
 * - 없고 "보통"이 있으면: "당류가 보통으로 들어 있습니다"
 * - 모두 아니면: "많이 든 항목을 찾지 못했습니다"
 * 유제품 차단 모드에서는 쓰지 않는다. "유제품을 찾지 못했다"처럼 우유가 없다는 말로 읽힐 수 있어서다(ResultDrawer.tsx).
 * 차단 모드의 판정 아래에는 유제품을 뺀 세 항목만 말하는 otherAxesLine을 쓴다. 우유 판정과 겹치지 않게 "유제품"이라는 말을 넣지 않는다.
 * 확인할 테스트: tests/reason.test.ts, tests/explain.test.tsx
 */

import { AXIS_LIMITS } from '../../shared/engine/skinLoadEngine.ts';
import { AXIS_KEYS, AXIS_LABEL, type AxisKey, type SkinLoadResult } from '../../shared/types/domain.ts';

// 한글 마지막 글자에 받침이 있으면 "이", 없으면 "가".
function subject(word: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  const batchim = code >= 0 && code <= 11171 && code % 28 !== 0;
  return `${word}${batchim ? '이' : '가'}`;
}

const names = (keys: readonly AxisKey[]) => subject(keys.map((k) => AXIS_LABEL[k]).join(', '));

export function reasonLine(result: Pick<SkinLoadResult, 'axes'>): string {
  const ratio = (k: AxisKey) => result.axes[k] / AXIS_LIMITS[k];
  const many = AXIS_KEYS.filter((k) => ratio(k) >= 0.7);
  if (many.length > 0) return `${names(many)} 많습니다`;
  const some = AXIS_KEYS.filter((k) => ratio(k) >= 0.4);
  if (some.length > 0) return `${names(some)} 보통으로 들어 있습니다`;
  return '많이 든 항목을 찾지 못했습니다';
}

/**
 * 큰 문장이 말한 항목의 근거가 된 원재료: "버터, 탈지분유, 설탕 외 1개". 근거가 원재료가 아니라 영양성분표이면 null.
 * 문장만 보고는 왜 그런지 알려면 아래 막대까지 내려가야 했다(2026-12-31 점검). 차단 모드에서는 쓰지 않는다(판정 이유를 따로 보인다).
 */
export function evidenceLine(result: Pick<SkinLoadResult, 'axes' | 'matches'>, max = 3): string | null {
  const ratio = (k: AxisKey) => result.axes[k] / AXIS_LIMITS[k];
  const many = AXIS_KEYS.filter((k) => ratio(k) >= 0.7);
  const named = many.length > 0 ? many : AXIS_KEYS.filter((k) => ratio(k) >= 0.4);
  // 유제품은 조금만 들어도 넣는다. 빼면 원재료 목록만 본 사람이 유제품이 없다고 여긴다.
  const keys = AXIS_KEYS.filter((k) => named.includes(k) || (k === 'dairy' && result.axes.dairy > 0));
  const terms = [...new Set(keys.flatMap((k) => result.matches.filter((m) => m.axis === k).map((m) => m.term.replace(/^알레르기 표시: (.+)$/, '$1(알레르기 표시)'))))];
  if (terms.length === 0) return null;
  return terms.slice(0, max).join(', ') + (terms.length > max ? ` 외 ${terms.length - max}개` : '');
}

const OTHERS = AXIS_KEYS.filter((k) => k !== 'dairy');

/**
 * 유제품을 뺀 세 항목의 한 줄: "당류가 많습니다", "당류가 보통으로 들어 있습니다", "당류, 흰쌀·밀가루, 기름·지방은 많지 않습니다"
 * none: 많은 것도 보통인 것도 없을 때의 문장. 사진 결과는 "많지 않다"고 단정할 수 없어 다른 문장을 넘긴다(PhotoResultSheet.tsx).
 */
export function otherAxesLine(result: Pick<SkinLoadResult, 'axes'>, none?: string): string {
  const ratio = (k: AxisKey) => result.axes[k] / AXIS_LIMITS[k];
  const many = OTHERS.filter((k) => ratio(k) >= 0.7);
  if (many.length > 0) return `${names(many)} 많습니다`;
  const some = OTHERS.filter((k) => ratio(k) >= 0.4);
  if (some.length > 0) return `${names(some)} 보통으로 들어 있습니다`;
  return none ?? `${OTHERS.map((k) => AXIS_LABEL[k]).join(', ')}은 많지 않습니다`;
}
