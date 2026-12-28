/**
 * "유제품을 먹었나요?"의 세 버튼(안 먹음·조금·먹음). 홈과 피부 로그가 함께 쓴다(2026-12-28 유제품 쉬기 8주).
 * 모양과 접근성은 체크인 버튼(log/CheckinButtons.tsx)과 같다: role="group", 고른 버튼은 aria-pressed="true"와 brand 바탕, 글자를 키우면 줄이 내려간다.
 * 세 답의 색은 같다. "먹음"을 빨강이나 경고로 보이지 않는다. 먹은 날은 잘못한 날이 아니라 기록할 날이다.
 * 어느 날에 저장할지는 부르는 쪽(onPick)이 정한다. 확인할 테스트: tests/breakHome.test.tsx
 */

import type { DairyAnswer } from '../../../shared/engine/dairyBreak.ts';

export const DAIRY_LABEL: Record<DairyAnswer, string> = { none: '안 먹음', little: '조금', ate: '먹음' };
const ANSWERS = Object.keys(DAIRY_LABEL) as DairyAnswer[];

export function DairyButtons({ value, onPick, labelledBy }: { value: DairyAnswer | undefined; onPick: (a: DairyAnswer) => void; labelledBy: string }) {
  return (
    // 글자를 키운 화면에서는 칸이 4rem보다 좁아지지 않도록 줄이 내려간다(체크인 버튼과 같은 규칙).
    <div role="group" aria-labelledby={labelledBy} className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,4rem),1fr))] gap-2">
      {ANSWERS.map((a) => {
        const on = value === a;
        return (
          <button key={a} type="button" aria-pressed={on} onClick={() => onPick(a)}
            className={`flex min-h-14 items-center justify-center rounded-[var(--radius-control)] border px-1 py-2 text-sm transition-colors duration-150 active:scale-[0.97] ${on ? 'pop border-brand bg-brand font-semibold text-white' : 'border-hairline bg-surface text-ink-secondary hover:border-brand/30'}`}>
            {DAIRY_LABEL[a]}
          </button>
        );
      })}
    </div>
  );
}
