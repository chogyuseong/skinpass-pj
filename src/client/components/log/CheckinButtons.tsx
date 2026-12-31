/**
 * 아침 피부 체크인의 네 버튼(맑음·유분·좁쌀·화농성·홍조). 홈과 피부 로그가 함께 쓴다(2026-12-25).
 * 고른 버튼은 aria-pressed="true"이고 brand 바탕으로 바뀌며 한 번 짧게 튄다(index.css의 .pop).
 * 버튼마다 작은 선 그림이 있다(화면 읽기에서는 숨긴다). 그림은 상태를 알아보기 쉽게 할 뿐 피부를 그리지 않는다.
 * 어느 날에 저장할지는 부르는 쪽(onPick)이 정한다. 확인할 테스트: tests/home.test.tsx, tests/logging.test.tsx, tests/dayRollover.test.tsx
 */

import type { SkinStatus } from '../../../shared/types/domain.ts';
import { STATUS_LABEL } from '../../lib/format.ts';

const STATUSES = Object.keys(STATUS_LABEL) as SkinStatus[];

// 24칸 선 그림. 넷 모두 같은 둥근 얼굴 윤곽(표정 없음) 안의 무늬로 한 벌처럼 보인다(2026-12-25 검토).
// 맑음은 빛 반사, 유분·좁쌀은 작은 점 여러 개, 화농성은 조금 큰 점 둘, 홍조는 양 볼의 빗금. 징그럽거나 겁주는 모양은 피한다.
const FACE = 'M12 3.5a8.5 8.5 0 1 1 0 17a8.5 8.5 0 0 1 0-17z';
const ring = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
const ICONS: Record<SkinStatus, string[]> = {
  CLEAR: [FACE, 'M7.8 10.2a4.6 4.6 0 0 1 2.6-2.8', 'M15.8 15.6h.01'],
  OILY_CONGESTED: [FACE, 'M9 9.5h.01', 'M12.5 8.8h.01', 'M15.2 10.6h.01', 'M8.6 13.4h.01', 'M11.6 12.6h.01', 'M14.6 14.4h.01'],
  INFLAMED_ACNE: [FACE, ring(9.8, 10.6, 1.5), ring(14.6, 14.2, 1.2)],
  REDNESS: [FACE, 'M6.6 14l1.6-1.6', 'M7.8 15.6l1.6-1.6', 'M14.6 14l1.6-1.6', 'M15.8 15.6l1.6-1.6'],
};

export function CheckinButtons({ value, onPick, labelledBy }: { value: SkinStatus | undefined; onPick: (s: SkinStatus) => void; labelledBy: string }) {
  return (
    // 넷이 한 줄에 들어가지 않으면(320px 화면, 키운 글자) 둘씩 두 줄로 놓는다. 전에는 셋과 하나로 나뉘었다(2026-12-31). rem이라 글자 크기를 따른다.
    <div className="@container"><div role="group" aria-labelledby={labelledBy} className="grid grid-cols-2 gap-2 @min-[16.5rem]:grid-cols-4">
      {STATUSES.map((s) => {
        const on = value === s;
        return (
          <button key={s} type="button" aria-pressed={on} onClick={() => onPick(s)}
            className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-[var(--radius-control)] border px-0.5 py-2 text-sm transition-colors duration-150 active:scale-[0.97] ${on ? 'pop border-brand bg-brand font-semibold text-white' : 'border-hairline bg-surface text-ink-secondary hover:border-brand/30'}`}>
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {ICONS[s].map((d) => <path key={d} d={d} />)}
            </svg>
            {STATUS_LABEL[s]}
          </button>
        );
      })}
    </div></div>
  );
}
