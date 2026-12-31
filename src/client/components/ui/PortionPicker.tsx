/**
 * 먹은 양 고르기. 기본은 1개이며 고른 값은 lib/portion.ts의 PORTIONS 중 하나다.
 * 글자를 키운 화면에서는 이름이 위로 올라가고 칸이 두 줄(2×2)로 내려간다. 전에는 "1.5개"가 한 글자씩 쪼개졌다(2026-12-25).
 * 칸의 이름은 labels로 바꿀 수 있다(음식 사진은 "절반 / 전부 / 1.5배 / 2배", lib/portion.ts의 PHOTO_PORTION_LABELS). 기본은 PORTIONS의 이름이다.
 * 칸 너비 기준이 rem이라 100% 글자에서는 지금처럼 한 줄 네 칸이다. 고른 표시는 칸 사이를 미끄러진다(ui/Segments.tsx).
 */

import { useId } from 'react';
import { Segments, segment } from './Segments.tsx';
import { PORTIONS, type Portion } from '../../lib/portion.ts';

export function PortionPicker({ value, onChange, labels }: { value: Portion; onChange: (p: Portion) => void; labels?: Record<Portion, string> }) {
  const id = useId();
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span id={id} className="shrink-0 text-sm font-semibold">먹은 양</span>
      <Segments role="group" aria-labelledby={id} className="grid min-w-[min(100%,15rem)] flex-1 grid-cols-[repeat(auto-fit,minmax(min(100%,3.5rem),1fr))]">
        {PORTIONS.map(([p, fallback]) => { const label = labels?.[p] ?? fallback; return (
          <button key={p} type="button" aria-pressed={value === p} onClick={() => onChange(p)}
            className={`min-h-11 whitespace-nowrap px-1 text-sm ${segment(value === p)}`}>{label}</button>
        ); })}
      </Segments>
    </div>
  );
}
