/**
 * 등록되지 않은 바코드의 안내. 정보가 없다는 것을 안전하다는 뜻으로 오해하지 않게 쓴다.
 *
 * 첫 스캔이 막다른 길이 되지 않게, 사용자가 포장지에서 본 우유 표시를 남기고(store의 labelChecks) 바로 직접 기록할 수 있게 한다.
 * - 답은 이 기기에만 저장한다. 서버로 보내지 않는다(docs/decisions/0003). 등록 요청에는 바코드 숫자만 간다.
 * - 사용자의 답은 앱이 검수한 정보가 아니다. 결과 창의 "우유 표시 없음"(검수, 두 번 확인)과 같은 색·모양으로 보이지 않고,
 *   "안전" 같은 말을 쓰지 않으며, 점수·판정·대체품 추천에 쓰지 않는다(docs/decisions/0002, docs/개발안내.md "주의").
 * - "있음"이라 답했으면 직접 기록 창에서 우유 항목을 미리 골라 둔다.
 * 확인할 테스트: tests/unknownProduct.test.tsx, tests/requestWatch.test.tsx의 "등록 요청 창"
 */

import { X } from 'lucide-react';
import { useState } from 'react';
import { ApiError, requestProduct } from '../../lib/api.ts';
import { ManualLogSheet } from '../log/ManualLogSheet.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { useSkinPassStore, type LabelCheck } from '../../store/useSkinPassStore.ts';

const MILK_CHOICES: readonly [LabelCheck['milk'] | null, string][] = [['yes', '있음'], ['no', '없음'], [null, '모르겠음']];

export function UnknownProductSheet({ barcode, onClose, onSearch }: { barcode: string; onClose: () => void; onSearch: () => void }) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');
  const [manual, setManual] = useState(false);
  // "모르겠음"은 저장하지 않으므로, 이번에 고른 것인지만 화면에 표시한다.
  const [unsure, setUnsure] = useState(false);
  const addRequest = useSkinPassStore((s) => s.addRequest);
  const milk = useSkinPassStore((s) => s.labelChecks.find((c) => c.code === barcode)?.milk ?? null);
  const setLabelCheck = useSkinPassStore((s) => s.setLabelCheck);
  async function send() {
    setState('sending');
    setError('');
    try {
      await requestProduct(barcode);
      // 등록되면 알리려고 기기에 남긴다(lib/requestWatch.ts).
      addRequest(barcode);
      setState('sent');
    } catch (e) {
      setState('idle');
      setError(e instanceof ApiError ? e.message : '등록 요청을 보내지 못했습니다.');
    }
  }
  function answer(value: LabelCheck['milk'] | null) {
    setLabelCheck(barcode, value);
    setUnsure(value === null);
  }
  const pressed = (value: LabelCheck['milk'] | null) => (value === null ? unsure && milk === null : milk === value);
  return (
    <>
      <Sheet label="등록되지 않은 상품" onClose={onClose}>
        <div className="p-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
          <div className="flex items-start justify-between gap-4">
            <h2 className="text-lg font-semibold">아직 등록되지 않은 상품입니다</h2>
            <button type="button" onClick={onClose} aria-label="닫기" className="-mr-3 -mt-2 grid size-11 shrink-0 place-items-center"><X size={20} strokeWidth={1.5} /></button>
          </div>
          <p className="text-sm text-ink-muted">바코드 {barcode}</p>
          <p className="mt-3 text-ink-secondary">아직 확인할 수 있는 정보가 없습니다. 우유를 피해야 한다면 포장지의 알레르기 표시에서 우유를 확인하세요.</p>
          <fieldset className="mt-4">
            <legend className="mb-2 text-sm font-semibold">포장지의 알레르기 표시에 '우유'가 있나요?</legend>
            <div className="grid grid-cols-3 gap-px overflow-hidden rounded-[var(--radius-control)] border border-hairline bg-hairline">
              {MILK_CHOICES.map(([value, text]) => (
                <button key={text} type="button" aria-pressed={pressed(value)} onClick={() => answer(value)}
                  className={`min-h-12 px-2 text-sm ${pressed(value) ? 'pop bg-brand font-semibold text-white' : 'bg-surface'}`}>{text}</button>
              ))}
            </div>
            {milk ? (
              // 검수한 결과처럼 보이지 않게 색을 넣지 않은 메모 모양으로 보인다.
              <div role="status" className="mt-2 rounded-[var(--radius-control)] border border-dashed border-hairline p-3 text-sm text-ink-secondary">
                <p>내가 포장지에서 확인함: {milk === 'yes' ? '우유 표시 있음' : '우유 표시를 못 찾음'} (앱이 검수한 정보 아님)</p>
                {milk === 'no' && <p className="mt-1">표시를 놓쳤거나 원재료가 바뀌었을 수 있습니다. 먹을 때마다 포장지를 다시 확인하세요.</p>}
              </div>
            ) : (
              <p className="mt-2 text-xs text-ink-muted">답은 이 기기에만 저장되고, 이 바코드를 다시 비추면 보여 드립니다.</p>
            )}
          </fieldset>
          <button type="button" onClick={onSearch} className="btn-primary mt-4 h-12 w-full">이름으로 찾기</button>
          <button type="button" onClick={() => setManual(true)} className="btn-secondary mt-2 h-12 w-full">이 상품 직접 기록하기</button>
          {state === 'sent'
            ? <p role="status" className="mt-2 flex min-h-12 items-center justify-center text-center text-sm">등록 요청을 보냈습니다. 등록되면 앱을 열 때 알려 드립니다.</p>
            : <button type="button" disabled={state === 'sending'} onClick={() => void send()} className="btn-secondary mt-2 h-12 w-full">등록 요청하기</button>}
          {error && <p role="alert" className="mt-2 text-sm text-high">{error}</p>}
          <p className="mt-2 text-xs text-ink-muted">등록 요청에는 바코드 숫자만 전송됩니다.</p>
        </div>
      </Sheet>
      {/* 안내 창 위에 연다. 그냥 닫으면 안내로 돌아오고, 기록하면 둘 다 닫는다. */}
      {manual && <ManualLogSheet barcode={barcode} initialSelected={milk === 'yes' ? ['dairy'] : []} onClose={() => setManual(false)} onSaved={onClose} />}
    </>
  );
}
