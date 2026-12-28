/**
 * 유제품 쉬기 8주를 시작하기 전의 안내 창. "오늘부터 시작하기"를 눌러야 시작된다(홈의 시작하기와 끝난 뒤의 새로 시작하기가 연다).
 * - 하루 먹었다고 다시 시작하지 않아도 된다는 것, 언제든 그만둘 수 있다는 것, 칼슘을 다른 음식으로 챙기라는 것을 먼저 알린다.
 * - 우유 알레르기가 있는 사람에게 처음 2주에 평소대로 먹으라고 하지 않는다. 그런 사람은 유제품 완전 차단을 쓰라고 적는다.
 * - 결과는 내 기록의 전후 비교일 뿐 유제품 때문인지 알려 주지 않는다고 미리 적는다. 시작 버튼 바로 위에 따로 두어 누르기 전에 꼭 보이게 한다.
 * - 2026-12-28 음식 사진부터 홈의 쉬기 카드는 한 줄이다. 그 카드에서 뺀 설명(2주·6주, 하루 두 번, 8주 뒤 비교)은 모두 여기에 있다.
 * 확인할 테스트: tests/breakHome.test.tsx
 */

import { X } from 'lucide-react';
import { useSkinPassStore } from '../../store/useSkinPassStore.ts';
import { Sheet } from '../ui/Sheet.tsx';

const POINTS = [
  '처음 2주는 평소대로 드시며 기록하고, 다음 6주는 유제품(우유, 치즈, 요거트, 아이스크림 등)을 쉬어 봅니다.',
  '매일 두 번 누르면 됩니다. 어제 유제품을 먹었는지, 오늘 아침 피부가 어떤지입니다.',
  '하루 먹었어도 그대로 이어 가면 됩니다. 그날은 먹었다고 답하면 되고, 언제든 그만둘 수 있습니다.',
  '유제품을 쉬는 동안 칼슘은 두부, 멸치, 뼈째 먹는 생선, 짙은 초록 채소, 칼슘을 더한 두유 같은 다른 음식으로 챙기세요.',
  '8주 뒤에는 쉬기 전과 쉬는 동안의 내 기록을 나란히 보여 드립니다.',
];

export function StartBreakSheet({ onClose }: { onClose: () => void }) {
  const startBreak = useSkinPassStore((s) => s.startBreak);
  return (
    <Sheet label="유제품 쉬기 8주 시작하기" onClose={onClose}>
      <div className="space-y-4 px-5 pb-[calc(16px+env(safe-area-inset-bottom))] pt-1">
        <div className="flex items-start justify-between gap-4">
          <h2 className="pt-2 text-lg font-semibold">유제품 쉬기 8주</h2>
          <button type="button" onClick={onClose} aria-label="닫기" className="-mr-3 grid size-11 shrink-0 place-items-center"><X size={20} strokeWidth={1.5} /></button>
        </div>
        <ul className="list-disc space-y-2 pl-5 text-ink-secondary">{POINTS.map((p) => <li key={p}>{p}</li>)}</ul>
        <p className="rounded-[var(--radius-control)] border border-hairline bg-canvas px-3 py-2.5 text-sm">
          <b className="font-semibold">성장기이거나 임신·수유 중이거나 치료 중이라면 시작하기 전에 의사와 상의하세요.</b> 우유 알레르기가 있다면 처음 2주에도 유제품을 드시지 말고, 프로필에서 유제품 완전 차단을 켜세요.
        </p>
        <div>
          <p className="mb-3 font-semibold">나란히 보여 드릴 뿐, 유제품 때문인지는 이 기록만으로 알 수 없습니다.</p>
          <button type="button" data-autofocus onClick={() => { startBreak(); onClose(); }} className="btn-primary h-12 w-full">오늘부터 시작하기</button>
        </div>
      </div>
    </Sheet>
  );
}
