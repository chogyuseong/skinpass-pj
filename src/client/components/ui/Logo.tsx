/**
 * 스킨패스 로고. 둥근 보라 바탕 위의 바코드 막대.
 * 판정을 떠올리게 하는 모양(느낌표, 체크)은 넣지 않는다. 짧은 막대와 점은 "!"로 읽혀 뺐다(2026-12-09).
 * 홈 화면 아이콘(public/icon-192.png, icon-512.png)도 같은 모양이다. 모양을 바꾸면 scripts/make-icons.mjs로 아이콘을 다시 만든다.
 */

import { BRAND } from '../../../shared/config/brand.ts';

/** 바코드 막대: [x, 너비, 높이]. 64×64 칸 기준, 가운데 정렬 */
export const MARK_BARS: readonly [number, number, number][] = [[17.5, 4, 30], [24.5, 2, 30], [29.5, 6, 30], [38.5, 2, 30], [43.5, 3, 30]];

export function LogoMark({ size = 28, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className={className}>
      <rect width="64" height="64" rx="16" fill="var(--color-brand)" />
      {MARK_BARS.map(([x, w, h]) => <rect key={x} x={x} y={17} width={w} height={h} rx={1} fill="#fff" />)}
    </svg>
  );
}

/** 위쪽 제목줄과 소개 화면의 로고. 글자는 화면 낭독기에도 읽힌다. */
export function Logo({ large = false }: { large?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark size={large ? 44 : 26} />
      <span className={`font-extrabold tracking-[-0.02em] ${large ? 'text-[1.75rem]' : 'text-[1.0625rem]'}`}>{BRAND.nameKo}</span>
    </span>
  );
}
