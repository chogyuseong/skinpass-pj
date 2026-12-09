/**
 * 차단 모드의 상품 목록 위에 다는 안내. 목록(검색·예시)에서는 바코드로 찾은 것이 아니어서
 * 확인한 상품도 "확인되지 않음"으로 보인다(shared/engine/dairyVerdict.ts의 byBarcode). 이유를 몰라 앱이 오락가락한다고 느끼지 않게 알린다.
 * 쓰는 곳: layout/AppShell.tsx(검색), scanner/ScannerView.tsx(예시), home/HomeView.tsx(최근·예시 목록). className으로 모양만 바꿀 수 있다. 확인할 테스트: tests/explain.test.tsx
 */

import { useSkinPassStore } from '../../store/useSkinPassStore.ts';

export function ListVerdictNote({ className = 'border-b border-hairline' }: { className?: string }) {
  const strict = useSkinPassStore((s) => s.profile.strictDairyFree);
  if (!strict) return null;
  return (
    <p className={`bg-canvas px-4 py-2 text-sm text-ink-secondary ${className}`}>
      유제품 차단 중에는 바코드를 비춘 상품만 포장지 확인 기록을 보여 드립니다. 목록에서는 차단 대상이 아니면 "확인되지 않음"으로 보입니다.
    </p>
  );
}
