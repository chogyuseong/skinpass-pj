/**
 * 유제품이 든 메뉴를 우유 없이 고르는 법. 카페·외식 목록(components/dining/DiningExplorer.tsx)에서 펼치지 않아도 보인다(2026-12-28 유제품 쉬기 8주).
 *
 * - 유제품이 들었다고 알려진 메뉴(dairyStatus === 'contains')만 다룬다. 우유 여부를 모르는 메뉴에는 고르는 법을 보이지 않는다.
 * - 주문 팁(safeCustomTip)이 우유를 실제로 빼거나 바꾸는 말일 때만 "우유 없이 주문"(order)으로 팁을 그대로 보인다.
 *   "가장 작은 크기로 줄이세요", "나눠 먹고"처럼 양만 줄이는 팁은 우유를 쉬는 데 도움이 되지 않아 대신 고를 메뉴(cleanSwapMenu)를 보인다(swap).
 * - 아래 말에 걸리지 않는 팁은 모두 swap으로 떨어진다. 새 메뉴의 팁이 우유를 빼는 말인데 swap으로 보이면 여기에 말을 더한다.
 *   "치즈와 소스를 빼더라도 식빵의 우유 성분을 확인하세요"는 우유가 남는다는 말이라 걸리지 않아야 한다.
 * - 유제품 완전 차단 모드(strict)에서는 늘 대신 고를 메뉴만 돌려준다. 두유로 바꿔도 같은 기구를 써서 우유가 섞일 수 있어 "우유 없이 주문"을 앞에 권하지 않는다.
 *   펼친 설명의 "주문할 때"에는 팁이 그대로 남는다.
 * - 메뉴 정보는 공개된 구성으로 어림잡은 것이다. 목록 위에 "우유 성분은 매장에 확인하세요"를 함께 둔다.
 * - 대신 고를 메뉴는 같은 브랜드의 내장 메뉴 가운데 우유가 든 것으로 알려지지 않은 것만 적는다(shared/data/menuSwaps.ts, 2027-01-01 QA-24).
 *   마땅한 것이 없어 비어 있으면 "같은 매장에서 바꿀 메뉴를 찾지 못했습니다"(none)를 돌려준다. 억지로 권하지 않는다.
 *   브랜드 없는 일반 음식은 매장이 정해져 있지 않아 "바꿔 고를 만한 음식을 찾지 못했습니다"라고 한다.
 * 확인할 테스트: tests/dairyFreeOrder.test.ts, tests/menuSwaps.test.ts
 */

import { GENERAL_BRAND } from '../../shared/data/seedHelpers.ts';
import type { FranchiseMenu } from '../../shared/types/domain.ts';

const REMOVES_MILK = /두유나 오트|두유로 바꿔도|우유를 바꿀|우유 대체|우유를 빼고|밀크 없이|치즈를 빼|치즈 토핑을 빼|크림과 시럽을 빼고/;

export const NO_SWAP = '같은 매장에서 바꿀 메뉴를 찾지 못했습니다';
export const NO_GENERAL_SWAP = '바꿔 고를 만한 음식을 찾지 못했습니다';

export function dairyFreeOrder(m: FranchiseMenu, strict: boolean): { kind: 'order' | 'swap' | 'none'; text: string } | null {
  if (m.dairyStatus !== 'contains') return null;
  if (!strict && m.safeCustomTip && REMOVES_MILK.test(m.safeCustomTip)) return { kind: 'order', text: m.safeCustomTip };
  if (m.cleanSwapMenu) return { kind: 'swap', text: m.cleanSwapMenu };
  return { kind: 'none', text: m.brandName === GENERAL_BRAND ? NO_GENERAL_SWAP : NO_SWAP };
}
