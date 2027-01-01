/**
 * 물방울. 피부 로그 맨 위(log/TodayLoad.tsx)에서는 오늘 피부 부하가 하루 한도의 얼마인지를 물이 차오른 높이로 보인다(원 그래프를 대신한다, 2026-12-25).
 * 2026-12-28부터 홈에서는 유제품 쉬기의 "56일 중 답한 날"을 같은 방울로 보인다(break/BreakCard.tsx). 그때는 label로 이름을 준다.
 *
 * - 맑은 유리 같은 방울 윤곽 안에 물빛 물(--color-drop, drop-deep)이 차 있고, 물결 두 겹이 서로 다른 속도로 출렁인다.
 *   방울 전체는 천천히 숨 쉬듯 커졌다 작아진다. 물빛은 늘 같고 등급 색으로 물들지 않는다. 상태는 높이와 이름(글자)으로 알린다.
 * - 기록해서 부하가 늘면(오늘 기록 수 count가 늘었을 때) 방울 하나가 떨어지고, 물결이 한 번 크게 일고, 수위가 부드럽게 오른다(data-drip="true").
 *   서버 정보로 점수만 고쳐져 부하가 는 때는 방울도 스크롤도 없이 수위만 바뀐다. 되돌리거나 지워 부하가 줄면 방울 없이 조용히 내려간다. 날짜가 바뀌었거나 처음 그릴 때(다른 탭에서 기록하고 온 때)도 떨어지지 않는다.
 *   결과 창의 기록 버튼은 기록과 창 닫기를 함께 하므로, 창이 닫히며 홈이 보이는 순간 이 장면이 보인다.
 * - 한도를 넘으면 묵직해진다(data-heavy="true"): 출렁임이 느려지고 아래가 조금 퍼진다. 물은 1에서 잘려 넘치지 않는다(lib/dropLevel.ts).
 * - 얼굴이나 뾰루지는 그리지 않는다. 피부가 나빠지는 모습으로 읽히지 않게 하기 위해서다.
 * - 겹은 HTML 칸이다. 물은 방울 모양 mask로 자른 칸 안에서 수면 칸과 물결 칸이 transform으로만 움직여, 브라우저가 합성만 한다.
 *   (전에는 SVG 안의 모양을 움직여 CPU 4배 느리게에서 메인 스레드 22%를 썼다. 지금은 2%.) 화면 밖이거나 창이 덮으면 반복을 멈춘다.
 * 움직임은 index.css의 "물방울" 구역에 있다. 움직임 줄이기를 켜면 반복 움직임은 멈추고 마지막 모습만 보인다.
 * 확인할 테스트: tests/loadDrop.test.tsx, tests/home.test.tsx
 */

import { canMove } from '../../lib/motion.ts';
import { useEffect, useId, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { dropLevel } from '../../lib/dropLevel.ts';
import { loadStatus, overBudget } from '../../lib/loadStatus.ts';

// 그림 칸(viewBox 200×220) 안의 방울. 꼭대기 (100, 8), 바닥 206.
const DROP_PATH = 'M100 8 C127 47 166 92 166 140 C166 177 136 206 100 206 C64 206 34 177 34 140 C34 92 73 47 100 8 Z';
// 물을 담는 HTML 칸을 방울 모양으로 자르는 mask. 크기에 따라 늘어나도록 SVG 그림으로 둔다.
const DROP_MASK = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 220"><path d="${DROP_PATH}"/></svg>`)}")`;
// 수면의 y. 높이 0이면 바닥 아래(물결까지 안 보임), 1이면 꼭대기 가까이(좁은 끝에서 물결이 보일 만큼 남긴다).
const EMPTY_Y = 218;
const FULL_Y = 34;
const surfaceY = (level: number) => EMPTY_Y - level * (EMPTY_Y - FULL_Y);
/** 그림 칸의 y를 물 칸 높이(220)에 대한 %로. 수면은 이 값만큼 아래로 내린 HTML 칸의 위쪽 끝이다. */
export const levelPercent = (y: number) => `${Math.round((y / 220) * 10000) / 100}%`;

// 물결 하나가 그려진 SVG 칸. 수면 위 TOP만큼, 아래 BOTTOM까지 그린다.
// BOTTOM은 출렁임(drop-slosh)이 물결을 세로로 0.6배까지 줄여도 방울 바닥(수면이 가장 낮아도 206 - 34 = 172 아래)을 덮을 만큼 깊다.
// 전에는 260이라 한도의 91%쯤에서 출렁일 때 바닥에 흰 띠가 보였다(260 × 0.6 = 156).
const TOP = 20;
const BOTTOM = 480;
/** 물결 하나의 모양. 한 주기(period)만큼 옆으로 밀면 같은 모양이 되어 끊김 없이 반복된다. */
// dy는 수면에서 위로 띄울 거리. 뒤 물결을 조금 높게 두어 두 겹이 겹쳐 보이게 한다.
function wavePath(period: number, amp: number, dy = 0): string {
  const start = -period * 2;
  let d = `M${start} ${-dy} Q${start + period / 4} ${-amp - dy} ${start + period / 2} ${-dy}`;
  for (let x = start + period / 2; x < 200 + period * 2; x += period / 2) d += ` T${x + period / 2} ${-dy}`;
  return `${d} L${200 + period * 2} ${BOTTOM} L${start} ${BOTTOM} Z`;
}
/**
 * 물결 칸. 그림 칸보다 양옆으로 두 주기씩 넓고, 수면 위 TOP부터 BOTTOM까지 높다.
 * SVG를 감싼 이 HTML 칸을 transform으로 한 주기만큼 옆으로 미는 것이 출렁임이다. SVG 안의 모양을 움직이면 매 장면 다시 그려야 하지만,
 * HTML 칸의 transform은 브라우저가 그려 둔 그림을 옮기기만 하므로(합성) 메인 스레드가 거의 쉰다.
 */
// gradient: 주면 위는 drop, 아래로 갈수록 drop-deep인 물빛을 이 이름으로 만들어 칠한다(앞 물결).
function Wave({ period, amp, dy = 0, className, fill, opacity, gradient }: { period: number; amp: number; dy?: number; className: string; fill?: string; opacity?: number; gradient?: string }) {
  const width = 200 + period * 4;
  return (
    <div className={`drop-wave ${className}`}
      style={{ left: `${(-period * 2 / 200) * 100}%`, top: `${(-TOP / 220) * 100}%`, width: `${(width / 200) * 100}%`, height: `${((TOP + BOTTOM) / 220) * 100}%`, '--wave-shift': `${(-period / width) * 100}%` } as CSSProperties}>
      <svg viewBox={`${-period * 2} ${-TOP} ${width} ${TOP + BOTTOM}`} preserveAspectRatio="none" className="size-full">
      {gradient && (
        // 물결 칸의 위에서 약 140(전의 0.55 지점)까지 drop에서 drop-deep으로 짙어진다.
        <defs><linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--color-drop)" /><stop offset="0.3" stopColor="var(--color-drop-deep)" /></linearGradient></defs>
      )}
      <path d={wavePath(period, amp, dy)} fill={gradient ? `url(#${gradient})` : fill} opacity={opacity} />
      </svg>
    </div>
  );
}

/**
 * 물방울이 보이지 않을 때 반복 움직임을 멈춘다(data-offscreen). 홈을 아래로 내렸거나 다른 탭에 가 있는 동안 CPU를 쓰지 않게 한다.
 * 창(Sheet)이 위를 덮은 때는 index.css가 멈춘다. IntersectionObserver가 없는 곳(jsdom, 오래된 브라우저)에서는 늘 움직인다.
 */
function usePauseOffscreen(root: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver !== 'function') return;
    const io = new IntersectionObserver(([entry]) => { if (entry) el.dataset.offscreen = entry.isIntersecting ? 'false' : 'true'; });
    io.observe(el);
    return () => io.disconnect();
  }, [root]);
}

// decorative: 소개 화면처럼 오늘 부하와 상관없는 장식으로 쓸 때. role과 이름 없이 화면 읽기에서 숨긴다.
// size: 너비(px). 높이는 그림 비율(200×220)을 따른다.
// label: 화면 읽기의 이름. 주지 않으면 "오늘 피부 부하 (상태)"다.
// count: 오늘 기록 수. 기록 수가 늘면서 부하가 늘었을 때만 방울을 떨어뜨린다. 서버 정보로 점수가 고쳐져 부하만 는 때는 수위만 조용히 바꾼다.
//        주지 않으면(소개 화면, 테스트) 부하가 늘 때 떨어뜨린다.
export function LoadDrop({ load, budget, dayKey, count, decorative = false, size = 184, label }: { load: number; budget: number; dayKey: string; count?: number; decorative?: boolean; size?: number; label?: string }) {
  const status = loadStatus(load, budget, count !== 0);
  const level = dropLevel(load, budget);
  // 묵직해지는 기준은 글자("한도를 넘음")와 같다. 꼭 채운 때는 묵직하지 않다(QA-27).
  const heavy = overBudget(load, budget);
  // 지난번에 그린 부하, 기록 수와 날짜. 바뀐 그 그리기에서 방울을 떨어뜨릴지 정한다(그리는 중에 상태를 맞추는 React의 방식).
  // n은 방울이 떨어질 때마다 늘어, 연달아 기록해도 방울과 물결이 처음부터 다시 움직이게 한다.
  // hold: 방울이 떨어지는 동안 수면을 지난 높이(fromY)에 붙잡아 둔다. 방울이 닿으면 놓아 수위가 오르고 물결이 크게 인다.
  const [seen, setSeen] = useState({ load, count, dayKey, drip: false, hold: false, n: 0, fromY: surfaceY(level) });
  if (seen.load !== load || seen.dayKey !== dayKey || seen.count !== count) {
    const recorded = count === undefined || seen.count === undefined || count > seen.count;
    const drip = seen.dayKey === dayKey && load > seen.load && recorded;
    // 방울 없이 바뀌는 때(줄었거나 조용히 고쳐진 때)는 붙잡지 않고 바로 새 높이로 옮긴다. 기록 수만 바뀐 때(0pt 음식)는 아무것도 하지 않는다.
    if (seen.load !== load || seen.dayKey !== dayKey) {
      setSeen({ load, count, dayKey, drip, hold: drip, n: drip ? seen.n + 1 : seen.n, fromY: seen.hold ? seen.fromY : surfaceY(dropLevel(seen.load, budget)) });
    } else {
      setSeen({ ...seen, count });
    }
  }
  // 목록 아래쪽의 상품을 열어 기록하고 창을 닫으면 홈이 스크롤된 채라 물방울이 화면 밖에 있다.
  // 그때는 홈 맨 위로 부드럽게 올리고, 올라가는 동안(--drip-wait) 방울이 기다리게 해 장면을 놓치지 않게 한다.
  // 창이 닫히며 Sheet가 여는 버튼으로 포커스를 되돌릴 때 그 버튼 쪽으로 스크롤되므로, 그 뒤에 도는 useEffect에서 잰다.
  const root = useRef<HTMLDivElement>(null);
  usePauseOffscreen(root);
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
  // 손가락으로 건드리면 물방울이 말랑하게 출렁인다. 뜻이 없는 장난이라 화면 읽기에는 알리지 않는다.
  const wobble = () => {
    if (!canMove()) return;
    root.current?.querySelector('.drop-squash')?.animate(
      [{ transform: 'none' }, { transform: 'scale(1.1, 0.88)' }, { transform: 'scale(0.94, 1.07)' }, { transform: 'scale(1.03, 0.97)' }, { transform: 'none' }], { duration: 820, easing: 'ease-in-out' });
  };
  const y = hold ? seen.fromY : surfaceY(level);
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  return (
    <div ref={root} {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': label ?? `오늘 피부 부하 ${status.label}` })}
      data-drip={seen.drip ? 'true' : 'false'} data-heavy={heavy ? 'true' : 'false'} onPointerDown={wobble} className="load-drop relative" style={{ width: size, height: Math.round((size * 220) / 200) }}>
      {/* 바닥의 옅은 그림자. 방울이 숨 쉴 때 반대로 줄었다 커진다. */}
      <div className="drop-shadow-blob" aria-hidden="true" />
      {/* 한도를 넘으면 이 겹이 아래로 조금 퍼진다(data-heavy). 숨 쉬는 움직임은 안쪽 겹이 맡아 서로 덮어쓰지 않는다. */}
      <div className="drop-squash">
        <div className="drop-body">
          {/* 빈 유리: 가운데는 밝고 가장자리와 아래로 갈수록 아주 옅은 물빛. 비어 있어도 맑은 방울로 보이게 한다. */}
          <svg viewBox="0 0 200 220" className="drop-layer" aria-hidden="true">
            <defs>
              <radialGradient id={`${id}-glass`} cx="0.42" cy="0.55" r="0.68">
                <stop offset="0" stopColor="#ffffff" />
                <stop offset="0.7" stopColor="var(--color-brand-tint)" stopOpacity="0.55" />
                <stop offset="1" stopColor="var(--color-drop)" stopOpacity="0.35" />
              </radialGradient>
            </defs>
            <path d={DROP_PATH} fill={`url(#${id}-glass)`} />
          </svg>
          {/* 물. 방울 모양 mask로 자른 HTML 칸 안에서 수면 칸이 오르내리고 물결 칸이 옆으로 흐른다. 모두 transform만 바뀐다. */}
          <div className="drop-water" style={{ maskImage: DROP_MASK, WebkitMaskImage: DROP_MASK }}>
            {/* 수면 높이. 처음 그릴 때는 바닥에서 차오르고, 그 뒤로는 높이가 바뀔 때 부드럽게 움직인다(기록한 때는 방울이 닿은 뒤). */}
            <div className="drop-level" style={{ transform: `translateY(${levelPercent(y)})` }}>
              <div key={n} className={`drop-slosh-box ${drip && !hold ? 'drop-slosh' : ''}`}>
                <Wave period={150} amp={7} dy={5} className="drop-wave-back" fill="var(--color-drop)" opacity={0.6} />
                <Wave period={110} amp={5} className="drop-wave-front" gradient={`${id}-water`} />
                {/* 물속에서 천천히 떠오르는 작은 기포 두 개. 물과 함께 움직이고, 물이 없으면 바닥 아래에 있어 보이지 않는다. */}
                <span className="drop-bubble" style={{ left: '39.7%', top: '17%', width: '2.6%', height: '2.36%' }} />
                <span className="drop-bubble drop-bubble-late" style={{ left: '58.1%', top: '24.6%', width: '1.8%', height: '1.64%' }} />
              </div>
            </div>
            {/* 기록할 때 떨어지는 방울 하나. 꼭대기 안쪽에서 지난 수면까지 떨어지고 사라진다. 평소에는 보이지 않는다. */}
            {seen.drip && (
              <svg key={`drip-${seen.n}`} viewBox="0 0 200 220" className="drop-layer overflow-visible" aria-hidden="true">
                <path className="drop-drip" d="M100 -12 C104 -6 107 -2 107 2 C107 6 104 9 100 9 C96 9 93 6 93 2 C93 -2 96 -6 100 -12 Z"
                  fill="var(--color-drop-deep)" style={{ '--drop-to': `${seen.fromY - 4}px` } as CSSProperties} />
              </svg>
            )}
            {/* 안쪽 가장자리의 흰 테. 유리의 두께처럼 보인다(바깥 반은 mask가 자른다). */}
            <svg viewBox="0 0 200 220" className="drop-layer" aria-hidden="true">
              <path d={DROP_PATH} fill="none" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="7" />
            </svg>
          </div>
          <svg viewBox="0 0 200 220" className="drop-layer overflow-visible" aria-hidden="true">
            <path d={DROP_PATH} fill="none" stroke="var(--color-drop-line)" strokeOpacity="0.38" strokeWidth="2" strokeLinejoin="round" />
            {/* 위쪽의 빛 반사 */}
            <path d="M71 84 C62 100 57 116 57 132" fill="none" stroke="#ffffff" strokeOpacity="0.9" strokeWidth="7" strokeLinecap="round" />
            <circle cx="80" cy="64" r="4" fill="#ffffff" opacity="0.9" />
          </svg>
        </div>
      </div>
    </div>
  );
}
