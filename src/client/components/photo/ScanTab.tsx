/**
 * 스캔 탭(2026-12-28 음식 사진). 맨 위에 [음식 사진]/[바코드] 두 갈래가 있다. 사진 갈래에서는 바코드 화면(ScannerView)을 그리지 않아 카메라도 켜지 않는다.
 *
 * 처음 갈래: 홈에서 고르고 왔으면(store의 scanMode) 그것, 검색에서 바코드 숫자를 넘겼으면(typedCode) 바코드,
 * 아니면 서버에 사진 모델이 있으면 사진, 없으면 바코드다(lib/photo.ts의 usePhotoStatus).
 * 서버의 답이 늦게 와도 사용자가 이미 고른 갈래나 켜진 카메라를 바꾸지 않는다.
 * - 사용자가 탭 안을 누르면 그때 보이던 갈래를 고른 것으로 본다(카메라 켜기 버튼을 누른 것도 여기에 든다).
 * - 이 기기가 전에 카메라를 켠 적이 있으면(cameraStarted) 바코드 화면이 열리자마자 카메라가 켜지므로, 답을 받기 전에 열었으면 바코드로 둔다.
 * 아직 아무것도 누르지 않았고 카메라도 켜지지 않았으면 사진 갈래로 바뀌어도 된다.
 * 확인할 테스트: tests/photoFlow.test.tsx, tests/client.test.tsx
 */

import { Camera, ScanBarcode } from 'lucide-react';
import { useState } from 'react';
import type { Product } from '../../../shared/types/domain.ts';
import { usePhotoStatus } from '../../lib/photo.ts';
import { useSkinPassStore, type ScanMode } from '../../store/useSkinPassStore.ts';
import type { Inspection } from '../result/ResultDrawer.tsx';
import type { BarcodeResult } from '../../lib/api.ts';
import { ScannerView } from '../scanner/ScannerView.tsx';
import { PhotoView } from './PhotoView.tsx';

export function ScanTab({ paused, onProduct, onBarcode, onSearch, onInspect, typedCode, onTypedCodeHandled }: {
  paused: boolean;
  onProduct: (p: Product) => void;
  onBarcode: (found: BarcodeResult) => void;
  onSearch: () => void;
  onInspect: (inspection: Inspection) => void;
  typedCode: string | null;
  onTypedCodeHandled: () => void;
}) {
  const status = usePhotoStatus();
  const scanMode = useSkinPassStore((s) => s.scanMode);
  const [picked, setPicked] = useState<ScanMode | null>(() =>
    scanMode ?? (typedCode ? 'barcode' : !status.known && useSkinPassStore.getState().cameraStarted ? 'barcode' : null));
  // 홈에서 다시 고르고 오거나 검색에서 바코드 숫자를 넘기면 그 갈래로 간다(렌더 중에 맞춘다).
  const [seenMode, setSeenMode] = useState(scanMode);
  if (seenMode !== scanMode) {
    setSeenMode(scanMode);
    if (scanMode) setPicked(scanMode);
  }
  if (typedCode && picked !== 'barcode') setPicked('barcode');
  const mode: ScanMode = picked ?? (status.ready ? 'photo' : 'barcode');
  const choice = (m: ScanMode) => `flex min-h-11 flex-1 items-center justify-center gap-2 px-3 text-sm ${mode === m ? 'bg-brand font-semibold text-white' : 'bg-surface'}`;
  return (
    <div className="flex h-full flex-col" onPointerDownCapture={() => { if (!picked) setPicked(mode); }} onKeyDownCapture={() => { if (!picked) setPicked(mode); }}>
      <div className="shrink-0 bg-surface px-4 pt-3">
        <div role="group" aria-label="찾는 방법" className="flex flex-wrap gap-px overflow-hidden rounded-[var(--radius-control)] border border-hairline bg-hairline">
          <button type="button" aria-pressed={mode === 'photo'} onClick={() => setPicked('photo')} className={choice('photo')}>
            <Camera size={18} strokeWidth={2} aria-hidden="true" />음식 사진
          </button>
          <button type="button" aria-pressed={mode === 'barcode'} onClick={() => setPicked('barcode')} className={choice('barcode')}>
            <ScanBarcode size={18} strokeWidth={2} aria-hidden="true" />바코드
          </button>
        </div>
      </div>
      {mode === 'photo'
        ? <PhotoView status={status} paused={paused} onBarcode={() => setPicked('barcode')} onSearch={onSearch} onInspect={onInspect} />
        : <ScannerView paused={paused} onProduct={onProduct} onBarcode={onBarcode} onSearch={onSearch} typedCode={typedCode} onTypedCodeHandled={onTypedCodeHandled} />}
    </div>
  );
}
