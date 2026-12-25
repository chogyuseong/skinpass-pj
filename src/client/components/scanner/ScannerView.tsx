/**
 * 스캔 화면. 바코드 인식, 사진 판독(꺼져 있으면 숨김), 예시 상품, 미등록 상품 안내를 다룬다.
 * 카메라가 켜져 있고 찾는 중이 아닐 때 틀 안에 오르내리는 선이 보인다(index.css의 .scan-line). 예시 목록은 차례로 올라온다(2026-12-25).
 *
 * run()이 한 번에 하나의 작업만 실행하고, 다른 화면이 열리면 진행 중이던 결과를 버린다.
 * 새 작업을 추가할 때도 run()을 거쳐야 늦게 온 결과가 보고 있는 화면을 바꾸지 않는다.
 */

import { Camera, ImageUp, ListChecks, LoaderCircle, ScanBarcode, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { PRODUCTS } from '../../../shared/data/seedData.ts';
import { tryAnalyzeProduct } from '../../../shared/engine/productAnalysis.ts';
import type { Product } from '../../../shared/types/domain.ts';
import { ApiError, lookupBarcode, scanLabel, type BarcodeResult } from '../../lib/api.ts';
import { track } from '../../lib/usage.ts';
import { compressImage } from '../../lib/imageCompress.ts';
import { todayLoad, useSkinPassStore } from '../../store/useSkinPassStore.ts';
import { keyDate, useToday } from '../../lib/useToday.ts';
import { ResultPill } from '../ui/ScorePill.tsx';
import { FoodIcon } from '../ui/FoodIcon.tsx';
import { foodArt } from '../../lib/foodKind.ts';
import { riseIn } from '../../lib/riseIn.ts';
import { features } from '../../features.ts';
import { Sheet } from '../ui/Sheet.tsx';
import { ListVerdictNote } from '../ui/ListVerdictNote.tsx';
import type { Inspection } from '../result/ResultDrawer.tsx';
import { CheckinReminder } from '../log/CheckinReminder.tsx';
import { UnknownProductSheet } from './UnknownProductSheet.tsx';
import { useCamera } from './useCamera.ts';
import { loadStatus } from '../../lib/loadStatus.ts';

// 예시 상품. 여기 적힌 순서로 보인다.
// 예시 상품. 홈(home/HomeView.tsx)의 목록도 최근 확인한 상품이 없으면 이것을 보여 준다.
export const SAMPLE_IDS = ['p-shin-black', 'p-type-banana-milk', 'p-dark-choco', 'p-maxim-mocha', 'p-honey-butter', 'p-maeil-soy'];

export function LoadStrip() {
  const logs = useSkinPassStore((s) => s.logs);
  const profile = useSkinPassStore((s) => s.profile);
  // 켜 둔 채 날짜가 바뀌면 새 오늘로 센다(QA-01).
  const load = todayLoad(logs, keyDate(useToday()));
  const ratio = load / profile.dailyLoadBudget;
  const status = loadStatus(load, profile.dailyLoadBudget);
  return (
    <div className="bg-surface px-4 pb-3 pt-2">
      <div className="flex items-center justify-between gap-3">
        {/* 상태 점은 제목줄·홈과 같다(lib/loadStatus.ts의 dot). */}
        <p className="inline-flex items-center gap-1.5 text-sm"><span className={`size-2 shrink-0 rounded-full ${status.dot}`} aria-hidden="true" />오늘 피부 부하 <b className="font-bold">{status.label}</b></p>
        <span className="shrink-0 rounded-[var(--radius-chip)] bg-brand-tint px-2 py-0.5 text-xs font-semibold text-brand">{profile.strictDairyFree ? '유제품 완전 차단' : '피부 관리'}</span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-brand-tint" role="progressbar" aria-label="오늘 피부 부하" aria-valuemin={0} aria-valuemax={profile.dailyLoadBudget} aria-valuenow={Math.min(load, profile.dailyLoadBudget)} aria-valuetext={status.label}>
        <div className={`fill-x h-full rounded-full ${status.bar}`} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
      </div>
    </div>
  );
}

// 카메라 화면의 네 모서리 표시
const CORNERS = ['left-0 top-0 border-l-2 border-t-2', 'right-0 top-0 border-r-2 border-t-2', 'bottom-0 left-0 border-b-2 border-l-2', 'bottom-0 right-0 border-b-2 border-r-2'];

export function ScannerView({ paused, onProduct, onBarcode: onFound, onInspect, onSearch, typedCode, onTypedCodeHandled }: {
  paused: boolean;
  onProduct: (p: Product) => void;
  onBarcode: (found: BarcodeResult) => void;
  onInspect: (i: Inspection) => void;
  onSearch: () => void;
  /** 검색에 입력한 바코드 숫자. 있으면 카메라로 읽은 것처럼 조회한다. */
  typedCode: string | null;
  onTypedCodeHandled: () => void;
}) {
  const profile = useSkinPassStore((s) => s.profile);
  const cameraStarted = useSkinPassStore((s) => s.cameraStarted);
  const startCamera = useSkinPassStore((s) => s.startCamera);
  const [busy, setBusy] = useState<'barcode' | 'label' | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [samples, setSamples] = useState(false);
  const captureInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  // 작업 번호. 취소하면 늘어나, 이전 작업의 결과가 화면에 반영되지 않는다.
  const runId = useRef(0);
  const working = useRef(false);
  const [unknown, setUnknown] = useState<string | null>(null);
  const suspended = paused || samples || unknown !== null;
  useEffect(() => {
    // 다른 화면이 열리면 진행 중이던 판독 결과를 버려 사용자가 보는 상품이 바뀌지 않게 한다.
    const cancel = () => { runId.current++; working.current = false; };
    if (suspended) {
      cancel();
      setBusy(null);
    }
    return cancel;
  }, [suspended]);

  const suspendedRef = useRef(suspended);
  useEffect(() => { suspendedRef.current = suspended; });

  async function run(kind: 'barcode' | 'label', task: () => Promise<() => void>) {
    if (working.current || suspendedRef.current) return;
    working.current = true;
    const id = ++runId.current;
    setBusy(kind);
    setMessage(null);
    try {
      const show = await task();
      if (id === runId.current) show();
    } catch (error) {
      if (id === runId.current) setMessage(error instanceof ApiError ? error.message : '사진을 읽지 못했습니다. 다시 촬영해 주세요.');
    } finally {
      if (id === runId.current) {
        working.current = false;
        setBusy(null);
      }
    }
  }
  // 404는 미등록 상품 안내로, 그 밖의 오류는 문구로 보여준다. 연결 문제를 미등록으로 말하지 않는다.
  const onBarcode = (code: string) => void run('barcode', async () => {
    try {
      const found = await lookupBarcode(code);
      // 결과를 실제로 보여 줄 때만 센다. 그 전에 취소된 조회는 세지 않는다(독립 리뷰 22-5).
      return () => { track('scan_found'); onFound(found); };
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return () => { track('scan_missing'); setUnknown(code); };
      throw error;
    }
  });
  const { videoRef, state, retry } = useCamera(suspended || !cameraStarted, onBarcode);
  // 검색 창이 닫혀 이 화면이 다시 활성화된 뒤에 조회한다. run()은 다른 창이 열려 있으면 실행하지 않기 때문이다.
  useEffect(() => {
    if (!typedCode || suspended) return;
    onTypedCodeHandled();
    onBarcode(typedCode);
    // onBarcode와 onTypedCodeHandled는 렌더링마다 새로 만들어지므로 의존성에 넣지 않는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typedCode, suspended]);
  // 권한 창에 답하지 않으면 '켜고 있습니다'가 계속 보이므로, 몇 초 뒤에 무엇을 해야 하는지 알려 준다.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (state !== 'starting' || suspended || !cameraStarted) return;
    const timer = setTimeout(() => setSlow(true), 4000);
    return () => clearTimeout(timer);
  }, [state, suspended, cameraStarted]);
  const analyzeImage = (source: Blob | HTMLVideoElement) => void run('label', async () => {
    const { extracted, alternatives } = await scanLabel(await compressImage(source), profile);
    return () => onInspect({ key: `scan-${Date.now()}`, payload: extracted, alternatives, freshness: null, product: null, byBarcode: false, sourceNote: '촬영한 사진에서 읽은 정보입니다. 빠지거나 잘못 읽은 글자가 있을 수 있습니다.' });
  });
  const shoot = () => {
    const video = videoRef.current;
    if (state === 'live' && video && video.videoWidth > 0) analyzeImage(video);
    else captureInput.current?.click();
  };
  const fileInput = (ref: typeof captureInput, label: string, capture: boolean) => (
    <input ref={ref} type="file" accept="image/*" {...(capture ? { capture: 'environment' as const } : {})} aria-label={label} tabIndex={-1} className="sr-only"
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (file) analyzeImage(file);
      }} />
  );
  const live = state === 'live';
  // 카메라 영역은 내용(네모 틀 176px + 위아래 여백 48px = 224px)보다 작아지지 않는다. 글자를 키워 아래 버튼이 커지면 화면이 스크롤된다(전에는 카메라 영역이 사라졌다).
  // 높이를 220px로 고정했을 때는 글자를 2배로 키우면 "카메라 켜기" 버튼이 잘렸다(2026-12-09). 그래서 최소 높이를 내용에 맞춘다.
  return (
    <div className="flex h-full min-h-[440px] flex-col">
      <h2 className="sr-only">바코드 스캔</h2>
      <LoadStrip />
      <CheckinReminder />
      <section aria-label="카메라" className={`relative flex min-h-min flex-1 items-center justify-center overflow-hidden py-6 ${live ? 'bg-ink text-white' : 'bg-brand-tint text-ink'}`}>
        <video ref={videoRef} muted playsInline autoPlay className={`absolute inset-0 size-full object-cover ${live ? '' : 'hidden'}`} aria-label="카메라 화면" />
        <div className="relative flex h-[46%] min-h-44 w-[78%] items-center justify-center py-6">
          {CORNERS.map((c) => <span key={c} aria-hidden="true" className={`absolute size-7 border-current ${live ? '' : 'text-brand'} ${c}`} />)}
          {/* 카메라가 비추는 중이라는 것을 알리는 선. 찾는 중이거나 안내 글이 떠 있으면 글을 가리지 않게 숨긴다. 움직임 줄이기에서는 멈춘 선으로 보인다. */}
          {live && !busy && !message && (
            <span aria-hidden="true" className="scan-line pointer-events-none absolute inset-x-3 top-3 bottom-3">
              <span className="block h-0.5 rounded-full bg-drop" />
            </span>
          )}
          <div className="px-5 text-center" aria-live="polite">
            {busy ? (
              <p className={`inline-flex items-center gap-2 px-3 py-2 ${live ? 'bg-ink' : ''}`}>
                <LoaderCircle size={20} strokeWidth={1.5} className="animate-spin" aria-hidden="true" />
                {busy === 'label' ? '라벨을 읽고 있습니다' : '상품을 찾고 있습니다'}
              </p>
            ) : message ? (
              <p className={`px-3 py-2 ${live ? 'bg-ink' : ''}`}>{message}</p>
            ) : !cameraStarted ? (
              // 새 기기는 권한 창이 갑자기 뜨지 않도록, 버튼을 누를 때 카메라를 켠다.
              <>
                {/* 방패 로고는 "안전"으로 읽힐 수 있어 스캔 틀 안에는 바코드 그림을 쓴다. 모서리는 따로 정한 14px 대신 버튼과 같은 radius-control 토큰을 쓴다. */}
                <span className="mx-auto mb-3 grid size-12 place-items-center rounded-[var(--radius-control)] bg-brand text-white" aria-hidden="true"><ScanBarcode size={24} strokeWidth={1.75} /></span>
                <p className="font-semibold">바코드를 비추면 상품을 찾아 드립니다</p>
                <button type="button" onClick={startCamera} className="btn-primary mt-4 min-h-12 px-6">카메라 켜기</button>
              </>
            ) : state === 'starting' ? (
              <>
                <p>카메라를 켜고 있습니다</p>
                {slow && <p className="mt-1 text-sm text-ink-secondary">카메라 권한을 묻는 창이 보이면 허용을 눌러 주세요. 이름이나 바코드 숫자로도 찾을 수 있습니다.</p>}
              </>
            ) : state === 'denied' || state === 'unavailable' ? (
              <>
                <p className="font-semibold">{state === 'denied' ? '카메라 권한이 꺼져 있습니다' : '카메라를 사용할 수 없습니다'}</p>
                <p className="mt-1 text-sm text-ink-secondary">{state === 'denied' ? '브라우저 설정에서 허용하거나 이름으로 찾아 보세요.' : '이름으로 찾거나 예시 상품을 골라 보세요.'}</p>
                <button type="button" onClick={retry} className="mt-1 min-h-11 px-3 text-sm font-semibold underline underline-offset-4">카메라 다시 켜기</button>
              </>
            ) : null}
          </div>
        </div>
      </section>
      <div className="shrink-0 bg-surface px-4 pb-4 pt-3">
        {/* 카메라가 꺼져 있으면 화면 안의 "바코드를 비추면 상품을 찾아 드립니다"와 겹치므로 숨긴다. */}
        {cameraStarted && <p className="text-center text-sm text-ink-secondary">{features.photoScan ? '바코드는 비추기만, 원재료명은 촬영하세요' : '상품 바코드를 네모 안에 비춰 주세요'}</p>}
        {features.photoScan && <>
        <p className="text-center text-xs text-ink-muted">촬영한 사진은 판독을 위해 Google Gemini로 전송됩니다</p>
        <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center">
          <button type="button" disabled={busy !== null} onClick={() => galleryInput.current?.click()} className="flex min-h-11 items-center gap-2 justify-self-start text-sm disabled:opacity-50">
            <ImageUp size={20} strokeWidth={1.5} aria-hidden="true" />사진 올리기
          </button>
          <button type="button" disabled={busy !== null} onClick={shoot} aria-label="원재료명 촬영" className="grid size-16 place-items-center rounded-full border-2 border-ink disabled:opacity-50">
            <span className="grid size-12 place-items-center rounded-full bg-ink text-white"><Camera size={20} strokeWidth={1.5} aria-hidden="true" /></span>
          </button>
        </div>
        </>}
        {!features.photoScan && (
          <button type="button" onClick={onSearch} className="btn-secondary mt-3 h-12 w-full">이름·바코드 숫자로 찾기</button>
        )}
        <button type="button" onClick={() => setSamples(true)} className="btn-secondary mt-3 h-12 w-full text-sm">
          <ListChecks size={20} strokeWidth={1.5} aria-hidden="true" />예시 상품으로 바로 체험
        </button>
      </div>
      {features.photoScan && fileInput(captureInput, '카메라로 촬영', true)}
      {features.photoScan && fileInput(galleryInput, '사진 선택', false)}
      {unknown && <UnknownProductSheet barcode={unknown} onClose={() => setUnknown(null)} onSearch={() => { setUnknown(null); onSearch(); }} />}
      {samples && (
        <Sheet label="예시 상품" onClose={() => setSamples(false)}>
          <div className="flex items-center justify-between border-b border-hairline py-1 pl-4 pr-1">
            <h2 className="font-semibold">예시 상품으로 체험하기</h2>
            <button type="button" onClick={() => setSamples(false)} aria-label="예시 상품 닫기" className="grid size-11 place-items-center"><X size={20} strokeWidth={1.5} /></button>
          </div>
          <ListVerdictNote />
          <ul className="divide-y divide-hairline pb-[env(safe-area-inset-bottom)]">
            {SAMPLE_IDS.flatMap((id) => PRODUCTS.find((p) => p.id === id) ?? []).map((p, i) => {
              const r = tryAnalyzeProduct(p, profile);
              return (
                <li key={p.id} {...riseIn(i, profile.strictDairyFree)}>
                  <button type="button" onClick={() => { setSamples(false); onProduct(p); }} className="flex min-h-16 w-full flex-wrap items-center gap-x-3 gap-y-1 py-2 pl-3 pr-4 text-left hover:bg-canvas">
                    <FoodIcon {...foodArt(p)} size={40} />
                    {/* 글자를 키우면 이름 칸이 5rem보다 좁아지기 전에 판정이 아랫줄로 내려간다(카페·외식 줄과 같은 규칙). */}
                    <span className="min-w-[min(100%,5rem)] flex-1"><span className="block">{p.name}</span><span className="text-sm text-ink-muted">{p.brand}</span></span>
                    <span className="ml-auto shrink-0"><ResultPill result={r} product={p} profile={profile} /></span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Sheet>
      )}
    </div>
  );
}
