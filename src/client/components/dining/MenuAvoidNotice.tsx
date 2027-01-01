/**
 * 카페·외식 메뉴의 "내가 피하는 것" 알림(2027-01-01, QA-22). 펼친 칸 맨 위에 둔다.
 * 결과 창의 알림(ui/AvoidNotice.tsx)과 같은 findAvoids(shared/engine/avoids.ts)로 찾지만, 메뉴에는 원재료 정보가 없어 말을 따로 한다.
 * - 메뉴 이름과 함정 설명에서만 찾는다. 브랜드 이름은 보지 않는다("메가MGC커피"의 커피가 딸기라떼에도 걸린다).
 *   주문 팁과 대신 고를 메뉴도 보지 않는다. 다른 메뉴의 이름이나 빼 달라는 재료가 적혀 있어서다.
 * - 찾으면: "피하는 것이 들어 있습니다: 새우·게·조개(새우)". 찾지 못한 나머지는 작은 글로 "달걀은 메뉴에 재료 정보가 없어 확인하지 못했습니다. 매장에 물어보세요."
 * - 하나도 못 찾으면: "메뉴에는 재료 정보가 없어 고른 것은 확인하지 못했습니다. 매장에 물어보세요." 들어 있지 않다고 말하지 않는다.
 * - 고른 것이 없으면 아무것도 그리지 않는다.
 * 확인할 테스트: tests/searchQa.test.tsx의 "QA-22"
 */

import { AVOID_PRESETS, findAvoids } from '../../../shared/engine/avoids.ts';
import type { FranchiseMenu } from '../../../shared/types/domain.ts';
import { FINDING_MARK } from '../../lib/findings.ts';
import { useSkinPassStore } from '../../store/useSkinPassStore.ts';

const ASK = '매장에 물어보세요.';

/** 마지막 글자에 받침이 있으면 "은", 없으면 "는". 한글이 아니면 둘 다 적는다. */
function topic(word: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code < 0 || code > 11171) return `${word}은(는)`;
  return `${word}${code % 28 === 0 ? '는' : '은'}`;
}

export function MenuAvoidNotice({ menu }: { menu: FranchiseMenu }) {
  const avoids = useSkinPassStore((s) => s.avoids);
  const chosen = [...AVOID_PRESETS.filter((p) => avoids.presets.includes(p.id)).map((p) => p.label), ...avoids.words];
  if (chosen.length === 0) return null;
  const found = findAvoids([menu.menuName, menu.hiddenTrapNote ?? ''], avoids);
  if (found.length === 0) return <p className="mb-3 text-sm text-ink-secondary">메뉴에는 재료 정보가 없어 고른 것은 확인하지 못했습니다. {ASK}</p>;
  const rest = chosen.filter((label) => !found.some((f) => f.label === label));
  const list = found.map((f) => (f.terms.length === 1 && f.terms[0] === f.label ? f.label : `${f.label}(${f.terms.join(', ')})`)).join(', ');
  return (
    <div className="mb-3 space-y-1 text-sm">
      <p className={`font-semibold ${FINDING_MARK.high.text}`}>피하는 것이 들어 있습니다: {list}</p>
      {rest.length > 0 && <p className="text-ink-secondary">{topic(rest.join(', '))} 메뉴에 재료 정보가 없어 확인하지 못했습니다. {ASK}</p>}
    </div>
  );
}
