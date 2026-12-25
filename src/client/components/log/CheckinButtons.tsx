/**
 * 아침 피부 체크인의 네 버튼(맑음·유분·좁쌀·화농성·홍조). 홈과 피부 로그가 함께 쓴다(2026-12-25).
 * 고른 버튼은 aria-pressed="true"이고 brand 바탕으로 바뀌며 한 번 짧게 튄다(index.css의 .pop).
 * 버튼마다 작은 선 그림이 있다(화면 읽기에서는 숨긴다). 그림은 상태를 알아보기 쉽게 할 뿐 피부를 그리지 않는다.
 * 어느 날에 저장할지는 부르는 쪽(onPick)이 정한다. 확인할 테스트: tests/home.test.tsx, tests/logging.test.tsx, tests/dayRollover.test.tsx
 */

import type { SkinStatus } from '../../../shared/types/domain.ts';
import { STATUS_LABEL } from '../../lib/format.ts';

const STATUSES = Object.keys(STATUS_LABEL) as SkinStatus[];

// 24칸 선 그림. 맑음은 둥근 빛, 유분·좁쌀은 물방울과 작은 점, 화농성은 솟은 둥근 점, 홍조는 볼의 빗금.
const ICONS: Record<SkinStatus, string[]> = {
  CLEAR: ['M12 5a7 7 0 1 1 0 14a7 7 0 0 1 0-14z', 'M9 9.5a3.5 3.5 0 0 1 3-1.5'],
  OILY_CONGESTED: ['M12 4c2.5 3.2 4.5 5.8 4.5 8.5a4.5 4.5 0 0 1-9 0C7.5 9.8 9.5 7.2 12 4z', 'M18.5 17.5h.01', 'M20 13.5h.01', 'M5 17h.01'],
  INFLAMED_ACNE: ['M4 17.5h16', 'M7.5 17.5a4.5 4.5 0 0 1 9 0', 'M12 14.2h.01'],
  REDNESS: ['M12 5a7 7 0 1 1 0 14a7 7 0 0 1 0-14z', 'M8.5 14l2-2.5', 'M11.5 15l2-2.5', 'M14.5 13.2l1.4-1.8'],
};

export function CheckinButtons({ value, onPick, labelledBy }: { value: SkinStatus | undefined; onPick: (s: SkinStatus) => void; labelledBy: string }) {
  return (
    // 글자를 키운 화면에서는 칸이 4rem보다 좁아지지 않도록 두 줄로 내려간다(rem이라 글자 크기를 따라 커진다).
    <div role="group" aria-labelledby={labelledBy} className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,4rem),1fr))] gap-2">
      {STATUSES.map((s) => {
        const on = value === s;
        return (
          <button key={s} type="button" aria-pressed={on} onClick={() => onPick(s)}
            className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-[var(--radius-control)] border px-1 py-2 text-sm transition-colors duration-150 active:scale-[0.97] ${on ? 'pop border-brand bg-brand font-semibold text-white' : 'border-hairline bg-surface text-ink-secondary hover:border-brand/30'}`}>
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {ICONS[s].map((d) => <path key={d} d={d} />)}
            </svg>
            {STATUS_LABEL[s]}
          </button>
        );
      })}
    </div>
  );
}
