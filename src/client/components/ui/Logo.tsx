/**
 * 스킨패스 로고. 사용자가 만든 시안(skinpass.html, 2026-12-09)의 표시: 검은 둥근 바탕 위의 흰 방패.
 * 홈 화면 아이콘(public/icon-192.png, icon-512.png)도 같은 모양이다. 모양을 바꾸면 scripts/make-icons.mjs도 고치고 다시 실행한다.
 */

import { BRAND } from '../../../shared/config/brand.ts';

/** 24×24 칸 기준의 방패 테두리와 안쪽 표시(시안과 같은 경로) */
export const MARK_PATHS = ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z', 'm9 12 2 2 4-4'] as const;

export function LogoMark({ size = 28, className = '' }: { size?: number; className?: string }) {
  return (
    <span aria-hidden="true" className={`grid shrink-0 place-items-center bg-brand text-white shadow-sm ${className}`}
      style={{ width: size, height: size, borderRadius: size * 0.29 }}>
      <svg width={size * 0.57} height={size * 0.57} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
        {MARK_PATHS.map((d) => <path key={d} d={d} />)}
      </svg>
    </span>
  );
}

/** 위쪽 제목줄과 소개 화면의 로고. 글자(스킨패스)는 화면 낭독기에도 읽힌다. BETA 표시는 읽지 않는다. */
export function Logo({ large = false }: { large?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark size={large ? 44 : 28} />
      <span className={`whitespace-nowrap font-bold tracking-[-0.025em] ${large ? 'text-[1.75rem]' : 'text-[1.0625rem]'}`}>{BRAND.nameKo}</span>
      {!large && <span aria-hidden="true" className="whitespace-nowrap rounded-md border border-hairline bg-surface px-1.5 py-0.5 text-[0.6875rem] font-medium text-ink-secondary">BETA</span>}
    </span>
  );
}
