/**
 * 스킨패스 로고. 사용자가 만든 시안(skinpass.html, 2026-12-09)의 표시(둥근 바탕 위의 흰 방패)를 따르되, 바탕색은 검정에서 자두색(brand)으로 바꿨다(2026-12-25).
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

/**
 * 위쪽 제목줄과 소개 화면의 로고. 글자(스킨패스)는 화면 낭독기에도 읽힌다. 베타 표시는 읽지 않는다.
 * 베타 표시는 영문 대문자 배지(BETA) 대신 테두리 없는 흐린 한글 글자로 둔다. 배지가 이름보다 눈에 띄었다(2026-12-17).
 * 글자 크기는 index.css의 단계를 따른다: 제목줄 18px(자간 그대로), 소개 화면 28px(자간 -0.02em).
 */
export function Logo({ large = false }: { large?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark size={large ? 44 : 28} />
      <span className={`whitespace-nowrap font-bold ${large ? 'text-hero tracking-[-0.02em]' : 'text-lg'}`}>{BRAND.nameKo}</span>
      {!large && <span aria-hidden="true" className="whitespace-nowrap text-2xs font-medium text-ink-muted">베타</span>}
    </span>
  );
}
