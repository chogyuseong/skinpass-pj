/**
 * 먹은 양 고르기. 기본은 1개이며 고른 값은 lib/portion.ts의 PORTIONS 중 하나다.
 */

import { useId } from 'react';
import { PORTIONS, type Portion } from '../../lib/portion.ts';

export function PortionPicker({ value, onChange }: { value: Portion; onChange: (p: Portion) => void }) {
  const id = useId();
  return (
    <div className="flex items-center gap-3">
      <span id={id} className="shrink-0 text-sm font-semibold">먹은 양</span>
      <div role="group" aria-labelledby={id} className="grid flex-1 grid-cols-4 gap-px overflow-hidden rounded-[var(--radius-control)] border border-hairline bg-hairline">
        {PORTIONS.map(([p, label]) => (
          <button key={p} type="button" aria-pressed={value === p} onClick={() => onChange(p)}
            className={`min-h-11 px-1 text-sm ${value === p ? 'bg-ink font-semibold text-white' : 'bg-surface'}`}>{label}</button>
        ))}
      </div>
    </div>
  );
}
