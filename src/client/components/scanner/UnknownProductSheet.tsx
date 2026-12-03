/**
 * 등록되지 않은 바코드의 안내. 정보가 없다는 것을 안전하다는 뜻으로 오해하지 않게 쓴다.
 */

import { X } from 'lucide-react';
import { useState } from 'react';
import { ApiError, requestProduct } from '../../lib/api.ts';
import { Sheet } from '../ui/Sheet.tsx';
import { useSkinPassStore } from '../../store/useSkinPassStore.ts';

export function UnknownProductSheet({ barcode, onClose, onSearch }: { barcode: string; onClose: () => void; onSearch: () => void }) {
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');
  const addRequest = useSkinPassStore((s) => s.addRequest);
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
  return (
    <Sheet label="등록되지 않은 상품" onClose={onClose}>
      <div className="p-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
        <div className="flex items-start justify-between gap-4">
          <h2 className="text-lg font-semibold">아직 등록되지 않은 상품입니다</h2>
          <button type="button" onClick={onClose} aria-label="닫기" className="-mr-3 -mt-2 grid size-11 shrink-0 place-items-center"><X size={20} strokeWidth={1.5} /></button>
        </div>
        <p className="text-sm text-ink-muted">바코드 {barcode}</p>
        <p className="mt-3 text-ink-secondary">아직 확인할 수 있는 정보가 없습니다. 우유를 피해야 한다면 포장지의 알레르기 표시에서 우유를 확인하세요.</p>
        <button type="button" onClick={onSearch} className="mt-4 h-12 w-full bg-ink font-semibold text-white">이름으로 찾기</button>
        {state === 'sent'
          ? <p role="status" className="mt-2 flex min-h-12 items-center justify-center text-center text-sm">등록 요청을 보냈습니다. 등록되면 앱을 열 때 알려 드립니다.</p>
          : <button type="button" disabled={state === 'sending'} onClick={() => void send()} className="mt-2 h-12 w-full border border-ink font-semibold disabled:opacity-50">등록 요청하기</button>}
        {error && <p role="alert" className="mt-2 text-sm text-high">{error}</p>}
        <p className="mt-2 text-xs text-ink-muted">등록 요청에는 바코드 숫자만 전송됩니다.</p>
      </div>
    </Sheet>
  );
}
