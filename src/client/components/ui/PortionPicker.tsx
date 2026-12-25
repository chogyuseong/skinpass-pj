/**
 * 먹은 양 고르기. 기본은 1개이며 고른 값은 lib/portion.ts의 PORTIONS 중 하나다.
 * 글자를 키운 화면에서는 이름이 위로 올라가고 칸이 두 줄(2×2)로 내려간다. 전에는 "1.5개"가 한 글자씩 쪼개졌다(2026-12-25).
 * 칸 너비 기준이 rem이라 100% 글자에서는 지금처럼 한 줄 네 칸이다. 고른 칸은 한 번 짧게 튄다(index.css의 .pop).
 */

import { useId } from 'react';
import { PORTIONS, type Portion } from '../../lib/portion.ts';

export function PortionPicker({ value, onChange }: { value: Portion; onChange: (p: Portion) => void }) {
  const id = useId();
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span id={id} className="shrink-0 text-sm font-semibold">먹은 양</span>
      <div role="group" aria-labelledby={id} className="grid min-w-[min(100%,15rem)] flex-1 grid-cols-[repeat(auto-fit,minmax(min(100%,3.5rem),1fr))] gap-px overflow-hidden rounded-[var(--radius-control)] border border-hairline bg-hairline">
        {PORTIONS.map(([p, label]) => (
          <button key={p} type="button" aria-pressed={value === p} onClick={() => onChange(p)}
            className={`min-h-11 whitespace-nowrap px-1 text-sm transition-colors duration-150 ${value === p ? 'pop bg-brand font-semibold text-white' : 'bg-surface'}`}>{label}</button>
        ))}
      </div>
    </div>
  );
}
