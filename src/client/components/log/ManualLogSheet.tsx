/**
 * 등록되지 않은 음식을 직접 기록하는 창. 이름과 들어 있던 것을 고르면 어림 점수로 기록한다(lib/manualLog.ts).
 * 먹은 시각은 지금으로 남기고, 바꾸려면 기록 목록에서 시각을 누른다. 확인할 테스트: tests/manualLog.test.tsx
 *
 * 등록되지 않은 바코드의 안내(components/scanner/UnknownProductSheet.tsx)에서도 연다. 이때는 바코드를 보여 주고,
 * 사용자가 포장지에서 우유 표시를 봤다고 답했으면 우유 항목을 미리 골라 둔다(initialSelected). 고른 것은 사용자가 바꿀 수 있다.
 */

import { X } from 'lucide-react';
import { useRef, useState } from 'react';
import type { AxisKey } from '../../../shared/types/domain.ts';
import { MANUAL_CHOICES, estimateManual } from '../../lib/manualLog.ts';
import { scalePortion, type Portion } from '../../lib/portion.ts';
import { useSkinPassStore } from '../../store/useSkinPassStore.ts';
import { PortionPicker } from '../ui/PortionPicker.tsx';
import { Sheet } from '../ui/Sheet.tsx';

export function ManualLogSheet({ onClose, onSaved, barcode, initialSelected = [], initialName = '' }: {
  onClose: () => void;
  /** 기록한 뒤 부른다. 없으면 onClose를 부른다. */
  onSaved?: () => void;
  /** 등록되지 않은 바코드에서 열었을 때 그 바코드 */
  barcode?: string;
  initialSelected?: readonly AxisKey[];
  /** 검색에서 찾지 못해 열었을 때 그 검색어 */
  initialName?: string;
}) {
  const addLog = useSkinPassStore((s) => s.addLog);
  const [name, setName] = useState(initialName);
  const [selected, setSelected] = useState<AxisKey[]>([...initialSelected]);
  const [portion, setPortion] = useState<Portion>(1);
  const [missing, setMissing] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const eaten = scalePortion(estimateManual(selected), portion);
  const toggle = (axis: AxisKey) => setSelected((s) => (s.includes(axis) ? s.filter((a) => a !== axis) : [...s, axis]));
  function save() {
    const trimmed = name.trim();
    if (!trimmed) {
      // 오류를 입력 칸과 연결하고 입력 칸으로 포커스를 옮긴다(QA-09). 누른 버튼에 머물면 무엇을 고쳐야 하는지 알기 어렵다.
      setMissing(true);
      nameInput.current?.focus();
      return;
    }
    addLog({ name: `${trimmed} (직접 기록)`, ...eaten, ...(portion === 1 ? {} : { portion }) });
    (onSaved ?? onClose)();
  }
  return (
    <Sheet label="직접 기록" onClose={onClose}>
      <div className="space-y-4 p-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
        <div className="flex items-start justify-between gap-4">
          <h2 className="text-lg font-semibold">직접 기록</h2>
          <button type="button" onClick={onClose} aria-label="닫기" className="-mr-3 -mt-2 grid size-11 shrink-0 place-items-center"><X size={20} strokeWidth={1.5} /></button>
        </div>
        {barcode && <p className="-mt-3 text-sm text-ink-muted">바코드 {barcode}</p>}
        <div>
          <label htmlFor="manual-name" className="block text-sm font-semibold">음식 이름</label>
          <input ref={nameInput} id="manual-name" data-autofocus type="text" aria-invalid={missing || undefined} aria-describedby={missing ? 'manual-name-error' : undefined} maxLength={40} value={name} onChange={(e) => { setName(e.target.value); setMissing(false); }}
            placeholder="예: 집에서 만든 떡볶이" className="mt-1 h-12 w-full rounded-[var(--radius-control)] border border-hairline px-3" />
          {missing && <p id="manual-name-error" role="alert" className="mt-1 text-sm text-high">음식 이름을 적어 주세요.</p>}
        </div>
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">들어 있던 것(여러 개 고를 수 있음)</legend>
          <div className="grid gap-px overflow-hidden rounded-[var(--radius-control)] border border-hairline bg-hairline">
            {MANUAL_CHOICES.map(([axis, label]) => (
              <button key={axis} type="button" aria-pressed={selected.includes(axis)} onClick={() => toggle(axis)}
                className={`min-h-12 px-3 text-left text-sm ${selected.includes(axis) ? 'pop bg-brand font-semibold text-white' : 'bg-surface'}`}>{label}</button>
            ))}
          </div>
        </fieldset>
        <PortionPicker value={portion} onChange={setPortion} />
        <p className="text-sm text-ink-secondary">원재료를 모르는 음식이라 고른 항목으로 어림잡은 점수입니다.</p>
        <button type="button" onClick={save} className="btn-primary h-12 w-full">기록 (+{eaten.totalScore}pt)</button>
      </div>
    </Sheet>
  );
}
