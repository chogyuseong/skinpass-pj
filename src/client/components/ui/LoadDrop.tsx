/**
 * 홈 위쪽의 물방울. 오늘 피부 부하가 하루 한도의 얼마인지를 물이 차오른 높이로 보인다(원 그래프를 대신한다, 2026-12-25).
 *
 * - 맑은 유리 같은 방울 윤곽 안에 장밋빛 물(--color-drop, drop-deep)이 차 있고, 물결 두 겹이 서로 다른 속도로 출렁인다.
 *   방울 전체는 천천히 숨 쉬듯 커졌다 작아진다. 물빛은 늘 같고 등급 색으로 물들지 않는다. 상태는 높이와 이름(글자)으로 알린다.
 * - 부하가 늘면(기록) 방울 하나가 떨어지고, 물결이 한 번 크게 일고, 수위가 부드럽게 오른다(data-drip="true").
 *   되돌리거나 지워 부하가 줄면 방울 없이 조용히 내려간다. 날짜가 바뀌었거나 처음 그릴 때(다른 탭에서 기록하고 온 때)도 떨어지지 않는다.
 *   결과 창의 기록 버튼은 기록과 창 닫기를 함께 하므로, 창이 닫히며 홈이 보이는 순간 이 장면이 보인다.
 * - 한도를 넘으면 묵직해진다(data-heavy="true"): 출렁임이 느려지고 아래가 조금 퍼진다. 물은 1에서 잘려 넘치지 않는다(lib/dropLevel.ts).
 * - 얼굴이나 뾰루지는 그리지 않는다. 피부가 나빠지는 모습으로 읽히지 않게 하기 위해서다.
 * 움직임은 index.css의 "물방울" 구역에 있다. 움직임 줄이기를 켜면 반복 움직임은 멈추고 마지막 모습만 보인다.
 * 확인할 테스트: tests/loadDrop.test.tsx, tests/home.test.tsx
 */

import { useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { dropLevel } from '../../lib/dropLevel.ts';
import { loadStatus } from '../../lib/loadStatus.ts';

// 그림 칸(viewBox 200×220) 안의 방울. 꼭대기 (100, 8), 바닥 206.
const DROP_PATH = 'M100 8 C127 47 166 92 166 140 C166 177 136 206 100 206 C64 206 34 177 34 140 C34 92 73 47 100 8 Z';
// 수면의 y. 높이 0이면 바닥 아래(물결까지 안 보임), 1이면 꼭대기 가까이(좁은 끝에서 물결이 보일 만큼 남긴다).
const EMPTY_Y = 218;
const FULL_Y = 34;
const surfaceY = (level: number) => EMPTY_Y - level * (EMPTY_Y - FULL_Y);

/** 물결 하나의 모양. 한 주기(period)만큼 옆으로 밀면 같은 모양이 되어 끊김 없이 반복된다. */
// dy는 수면에서 위로 띄울 거리. 뒤 물결을 조금 높게 두어 두 겹이 겹쳐 보이게 한다.
function wavePath(period: number, amp: number, dy = 0): string {
  const start = -period * 2;
  let d = `M${start} ${-dy} Q${start + period / 4} ${-amp - dy} ${start + period / 2} ${-dy}`;
  for (let x = start + period / 2; x < 200 + period * 2; x += period / 2) d += ` T${x + period / 2} ${-dy}`;
  return `${d} L${200 + period * 2.5} 260 L${start} 260 Z`;
}
const FRONT_WAVE = wavePath(110, 5);
const BACK_WAVE = wavePath(150, 7, 5);

// decorative: 소개 화면처럼 오늘 부하와 상관없는 장식으로 쓸 때. role과 이름 없이 화면 읽기에서 숨긴다.
// size: 너비(px). 높이는 그림 비율(200×220)을 따른다.
export function LoadDrop({ load, budget, dayKey, decorative = false, size = 184 }: { load: number; budget: number; dayKey: string; decorative?: boolean; size?: number }) {
  const status = loadStatus(load, budget);
  const level = dropLevel(load, budget);
  const heavy = load > budget;
  // 지난번에 그린 부하와 날짜. 바뀐 그 그리기에서 방울을 떨어뜨릴지 정한다(그리는 중에 상태를 맞추는 React의 방식).
  // n은 방울이 떨어질 때마다 늘어, 연달아 기록해도 방울과 물결이 처음부터 다시 움직이게 한다.
  // hold: 방울이 떨어지는 동안 수면을 지난 높이(fromY)에 붙잡아 둔다. 방울이 닿으면 놓아 수위가 오르고 물결이 크게 인다.
  const [seen, setSeen] = useState({ load, dayKey, drip: false, hold: false, n: 0, fromY: surfaceY(level) });
  if (seen.load !== load || seen.dayKey !== dayKey) {
    const drip = seen.dayKey === dayKey && load > seen.load;
    setSeen({ load, dayKey, drip, hold: drip, n: drip ? seen.n + 1 : seen.n, fromY: seen.hold ? seen.fromY : surfaceY(dropLevel(seen.load, budget)) });
  }
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  // 목록 아래쪽의 상품을 열어 기록하고 창을 닫으면 홈이 스크롤된 채라 물방울이 화면 밖에 있다.
  // 그때는 홈 맨 위로 부드럽게 올리고, 올라가는 동안(--drip-wait) 방울이 기다리게 해 장면을 놓치지 않게 한다.
  // 창이 닫히며 Sheet가 여는 버튼으로 포커스를 되돌릴 때 그 버튼 쪽으로 스크롤되므로, 그 뒤에 도는 useEffect에서 잰다.
  const root = useRef<HTMLDivElement>(null);
  const { n, drip, hold } = seen;
  useEffect(() => {
    const el = root.current;
    if (!el || !drip || !hold) return;
    const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const main = el.closest('main');
    const hidden = main !== null && el.getBoundingClientRect().top < main.getBoundingClientRect().top;
    const wait = hidden && !still ? 450 : 0;
    el.style.setProperty('--drip-wait', `${wait}ms`);
    if (hidden) main.scrollTo?.({ top: 0, behavior: still ? 'auto' : 'smooth' });
    // 방울이 떨어지는 시간(420ms, index.css의 drop-drip). 움직임 줄이기에서는 바로 놓는다.
    const timer = setTimeout(() => setSeen((s) => (s.n === n ? { ...s, hold: false } : s)), still ? 0 : wait + 400);
    return () => clearTimeout(timer);
  }, [n, drip, hold]);
  const y = hold ? seen.fromY : surfaceY(level);
  return (
    <div ref={root} {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': `오늘 피부 부하 ${status.label}` })}
      data-drip={seen.drip ? 'true' : 'false'} data-heavy={heavy ? 'true' : 'false'} className="load-drop relative" style={{ width: size, height: Math.round((size * 220) / 200) }}>
      <svg viewBox="0 0 200 220" className="size-full overflow-visible" aria-hidden="true">
        <defs>
          <clipPath id={`${id}-clip`}><path d={DROP_PATH} /></clipPath>
          {/* 빈 유리: 가운데는 밝고 가장자리와 아래로 갈수록 아주 옅은 장밋빛. 비어 있어도 맑은 방울로 보이게 한다. */}
          <radialGradient id={`${id}-glass`} cx="0.42" cy="0.55" r="0.68">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.7" stopColor="var(--color-brand-tint)" stopOpacity="0.55" />
            <stop offset="1" stopColor="var(--color-drop)" stopOpacity="0.35" />
          </radialGradient>
          <linearGradient id={`${id}-water`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--color-drop)" />
            <stop offset="0.55" stopColor="var(--color-drop-deep)" />
          </linearGradient>
        </defs>
        {/* 바닥의 옅은 그림자. 방울이 숨 쉴 때 반대로 줄었다 커진다. */}
        <ellipse className="drop-shadow-blob" cx="100" cy="213" rx="52" ry="5" fill="var(--color-brand)" opacity="0.09" />
        {/* 한도를 넘으면 이 겹이 아래로 조금 퍼진다(data-heavy). 숨 쉬는 움직임은 안쪽 겹이 맡아 서로 덮어쓰지 않는다. */}
        <g className="drop-squash">
        <g className="drop-body">
          <path d={DROP_PATH} fill={`url(#${id}-glass)`} />
          <g clipPath={`url(#${id}-clip)`}>
            {/* 수면 높이. 처음 그릴 때는 바닥에서 차오르고, 그 뒤로는 높이가 바뀔 때 부드럽게 움직인다(기록한 때는 방울이 닿은 뒤). */}
            <g className="drop-level" style={{ transform: `translateY(${y}px)` }}>
              <g key={n} className={drip && !hold ? 'drop-slosh' : undefined}>
                <path className="drop-wave-back" d={BACK_WAVE} fill="var(--color-drop)" opacity="0.6" />
                <path className="drop-wave-front" d={FRONT_WAVE} fill={`url(#${id}-water)`} />
                {/* 물속에서 천천히 떠오르는 작은 기포 두 개. 물과 함께 움직이고, 물이 없으면 바닥 아래에 있어 보이지 않는다. */}
                <circle className="drop-bubble" cx="82" cy="40" r="2.6" fill="#ffffff" opacity="0.7" />
                <circle className="drop-bubble drop-bubble-late" cx="118" cy="56" r="1.8" fill="#ffffff" opacity="0.6" />
              </g>
            </g>
            {/* 안쪽 가장자리의 흰 테. 유리의 두께처럼 보인다. */}
            <path d={DROP_PATH} fill="none" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="7" />
          </g>
          <path d={DROP_PATH} fill="none" stroke="var(--color-drop-line)" strokeOpacity="0.38" strokeWidth="2" strokeLinejoin="round" />
          {/* 위쪽의 빛 반사 */}
          <path d="M71 84 C62 100 57 116 57 132" fill="none" stroke="#ffffff" strokeOpacity="0.9" strokeWidth="7" strokeLinecap="round" />
          <circle cx="80" cy="64" r="4" fill="#ffffff" opacity="0.9" />
        </g>
        {/* 기록할 때 떨어지는 방울 하나. 꼭대기 안쪽에서 지난 수면까지 떨어지고 사라진다. 평소에는 보이지 않는다. */}
        {seen.drip && (
          <g key={`drip-${seen.n}`} clipPath={`url(#${id}-clip)`}>
            <path className="drop-drip" d="M100 -12 C104 -6 107 -2 107 2 C107 6 104 9 100 9 C96 9 93 6 93 2 C93 -2 96 -6 100 -12 Z"
              fill="var(--color-drop-deep)" style={{ '--drop-to': `${seen.fromY - 4}px` } as CSSProperties} />
          </g>
        )}
        </g>
      </svg>
    </div>
  );
}
