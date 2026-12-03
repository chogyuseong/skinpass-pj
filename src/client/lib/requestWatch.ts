/**
 * 등록 요청한 상품이 등록되었는지 확인해 알린다(고객 불편 분석 1번).
 *
 * - 요청한 바코드는 기기에만 남는다(store의 requests). 서버는 누가 요청했는지 모르므로 서버가 알릴 수 없다.
 * - 앱을 열 때 하루 한 번, 오래 묻지 않은 요청부터 MAX_CHECKS_PER_DAY개까지 바코드로 조회한다. 물은 시각을 남겨 돌아가며 묻는다(독립 리뷰 21-5).
 * - 찾으면 목록에서 빼고 중요한 알림으로 알린다. 404면 남기고, 연결 오류도 남겨 다음 날 다시 묻는다.
 * - REQUEST_KEEP_DAYS일이 지난 요청은 묻지 않고 지운다.
 * 부르는 곳: App.tsx(처음 열 때와 화면으로 돌아올 때). 확인할 테스트: tests/requestWatch.test.tsx
 */

import { useSkinPassStore } from '../store/useSkinPassStore.ts';
import { lookupBarcode, type BarcodeResult } from './api.ts';
import { dayKey } from './format.ts';

export const MAX_CHECKS_PER_DAY = 5;
export const REQUEST_KEEP_DAYS = 90;

export async function checkRequests({ lookup = lookupBarcode, now = new Date() }: { lookup?: (code: string) => Promise<BarcodeResult>; now?: Date } = {}): Promise<void> {
  const { requests, requestsCheckedOn } = useSkinPassStore.getState();
  const today = dayKey(now);
  if (requests.length === 0 || requestsCheckedOn === today) return;
  const oldest = now.getTime() - REQUEST_KEEP_DAYS * 86_400_000;
  const expired = requests.filter((r) => Date.parse(r.at) < oldest).map((r) => r.code);
  // 같은 날 다른 탭이 또 묻지 않게 먼저 표시한다.
  useSkinPassStore.getState().markRequestsChecked(today, expired);
  // 한 번도 묻지 않은 것('')이 먼저, 그다음 오래전에 물은 것. 같으면 먼저 요청한 것.
  const due = requests.filter((r) => !expired.includes(r.code))
    .sort((a, b) => (a.checkedAt ?? '').localeCompare(b.checkedAt ?? '') || a.at.localeCompare(b.at)).slice(0, MAX_CHECKS_PER_DAY);
  const results = await Promise.all(due.map(async (r) => {
    try {
      return { code: r.code, name: (await lookup(r.code)).hit.product.name };
    } catch {
      // 아직 등록되지 않음(404)이든 연결 오류든 요청은 남겨 두고 다음 날 다시 묻는다.
      return null;
    }
  }));
  const registered = results.filter((r): r is { code: string; name: string } => r !== null);
  const { markRequestsChecked, showToast } = useSkinPassStore.getState();
  markRequestsChecked(today, registered.map((r) => r.code), due.map((r) => r.code), now.toISOString());
  if (registered.length === 0) return;
  showToast(`등록 요청하신 상품이 등록되었습니다: ${registered.map((r) => r.name).join(', ')}. 바코드를 비춰 확인해 보세요.`, undefined, true);
}
