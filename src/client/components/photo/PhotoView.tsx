/**
 * 스캔 탭의 음식 사진 갈래(2026-12-28 음식 사진, 설계 docs/superpowers/specs/2026-12-28-food-photo-design.md 5절).
 *
 * 준비 전(서버에 모델이 없음, lib/photo.ts): "준비 중" 안내와 예시 셋, 바코드·이름·직접 기록으로 가는 버튼. 파일 입력이 없어 사진을 보낼 길이 없다.
 * 준비됨: "음식 사진 찍기"와 "앨범에서 고르기". 업체에 동의하지 않았거나 업체가 바뀌었으면 동의 창(PhotoConsentSheet)을 먼저 연다.
 *   고른 사진은 줄인 JPEG(lib/imageCompress.ts)만 보낸다. 읽는 동안 찍은 사진과 "취소"를 보인다.
 *   답에 따라: 음식 → 결과 창(PhotoResultSheet), 포장지 → 바코드와 같은 결과 창(onInspect), 음식 아님·흐림 → 안내와 직접 기록.
 *
 * 늦은 결과: 사진마다 작업 번호(job)를 매긴다. 취소, 다른 사진, 갈래 바꾸기·탭 떠남(이 화면이 사라짐), 검색·결과 창이 열림(paused)에서
 * 번호를 바꾸고 요청을 끊는다(AbortSignal). 번호가 다른 답은 버린다.
 * 사진: object URL로만 보여 주고, 창을 닫거나 다시 찍거나 취소하거나 이 화면이 사라질 때 거둔다(revokeObjectURL). 저장소와 localStorage에 남기지 않는다.
 * 예시는 PhotoResultSheet에 example로만 넘긴다. 그때는 기록 버튼이 없다.
 * 확인할 테스트: tests/photoFlow.test.tsx
 */

import { ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PRODUCTS } from '../../../shared/data/seedData.ts';
import { suggestAlternativeIds } from '../../../shared/engine/productAnalysis.ts';
import { InsufficientLabelDataError, analyzeFoodSkinLoad } from '../../../shared/engine/skinLoadEngine.ts';
import type { PhotoReading } from '../../../shared/photo/reading.ts';
import { ApiError } from '../../lib/api.ts';
import { foodArt } from '../../lib/foodKind.ts';
import { compressImage } from '../../lib/imageCompress.ts';
import { readPhoto, type PhotoStatus } from '../../lib/photo.ts';
import { PHOTO_EXAMPLES, type PhotoExample } from '../../lib/photoExamples.ts';
import { track } from '../../lib/usage.ts';
import { useSkinPassStore } from '../../store/useSkinPassStore.ts';
import { ManualLogSheet } from '../log/ManualLogSheet.tsx';
import type { Inspection } from '../result/ResultDrawer.tsx';
import { FoodIcon } from '../ui/FoodIcon.tsx';
import { PhotoConsentSheet } from './PhotoConsentSheet.tsx';
import { PhotoInput, type PhotoSource } from './PhotoInput.tsx';
import { PhotoResultSheet } from './PhotoResultSheet.tsx';

type Meal = Extract<PhotoReading, { kind: 'meal' }>;
type Phase =
  | { kind: 'idle' }
  | { kind: 'reading' }
  | { kind: 'meal'; reading: Meal }
  | { kind: 'message'; text: string; manual: boolean };

const LABEL_NOTE = '촬영한 사진에서 읽은 정보입니다. 빠지거나 잘못 읽은 글자가 있을 수 있습니다.';
const NONE_TEXT = {
  not_food: '음식을 찾지 못했습니다. 음식이 크게 보이게 다시 찍어 주세요.',
  unclear: '사진이 흐리거나 어두워 알아보지 못했습니다. 다시 찍어 주세요.',
} as const;

function Examples({ onOpen }: { onOpen: (e: PhotoExample) => void }) {
  return (
    <ul className="space-y-2">
      {PHOTO_EXAMPLES.map((e) => (
        <li key={e.id}>
          <button type="button" onClick={() => onOpen(e)} className="card flex min-h-16 w-full items-center gap-3 py-2.5 pl-3 pr-4 text-left">
            <FoodIcon {...foodArt({ name: e.reading.items[0]!.name, category: '' })} size={44} />
            <span className="min-w-0 flex-1">
              <span className="block text-xs text-ink-muted">예시</span>
              <span className="block font-semibold">{e.title}</span>
            </span>
            <ChevronRight size={18} strokeWidth={1.75} className="shrink-0 text-ink-muted" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}

export function PhotoView({ status, paused, onBarcode, onSearch, onInspect }: {
  status: PhotoStatus;
  /** 검색·결과 창이 열렸거나 시작 안내 중. 읽는 중이면 취소한다. */
  paused: boolean;
  onBarcode: () => void;
  onSearch: () => void;
  onInspect: (inspection: Inspection) => void;
}) {
  const consent = useSkinPassStore((s) => s.photoConsent);
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [photo, setPhoto] = useState<string | null>(null);
  const [asking, setAsking] = useState<PhotoSource | null>(null);
  const [example, setExample] = useState<PhotoExample | null>(null);
  const [manual, setManual] = useState(false);
  const job = useRef(0);
  const request = useRef<AbortController | null>(null);
  const photoUrl = useRef<string | null>(null);
  const camera = useRef<HTMLInputElement>(null);
  const album = useRef<HTMLInputElement>(null);

  const showPhoto = useCallback((url: string | null) => {
    if (photoUrl.current) URL.revokeObjectURL(photoUrl.current);
    photoUrl.current = url;
    setPhoto(url);
  }, []);
  /** 하던 작업을 버린다. 번호를 바꾸고 요청을 끊고 사진을 거둔다. */
  const drop = useCallback(() => {
    job.current++;
    request.current?.abort();
    request.current = null;
    showPhoto(null);
  }, [showPhoto]);
  useEffect(() => () => {
    job.current++;
    request.current?.abort();
    if (photoUrl.current) URL.revokeObjectURL(photoUrl.current);
  }, []);
  // 검색이나 다른 결과 창이 열리면 읽던 것을 버린다. 창 뒤에서 결과가 열리면 안 된다.
  useEffect(() => {
    if (!paused || phase.kind !== 'reading') return;
    drop();
    setPhase({ kind: 'idle' });
  }, [paused, phase.kind, drop]);

  async function send(file: File) {
    drop();
    const id = job.current;
    const controller = new AbortController();
    request.current = controller;
    showPhoto(URL.createObjectURL(file));
    setPhase({ kind: 'reading' });
    let image: Awaited<ReturnType<typeof compressImage>>;
    try {
      image = await compressImage(file);
    } catch {
      if (id !== job.current) return;
      drop();
      setPhase({ kind: 'message', text: '이 사진은 열 수 없습니다. 다른 사진을 골라 주세요.', manual: false });
      return;
    }
    if (id !== job.current) return;
    let reading: PhotoReading;
    try {
      reading = await readPhoto(image, controller.signal);
    } catch (error) {
      if (id !== job.current) return;
      drop();
      setPhase({ kind: 'message', text: error instanceof ApiError ? error.message : '사진을 읽지 못했습니다. 잠시 후 다시 찍어 주세요.', manual: false });
      return;
    }
    if (id !== job.current) return;
    request.current = null;
    track('photo_read');
    if (reading.kind === 'meal') return setPhase({ kind: 'meal', reading });
    drop();
    if (reading.kind === 'none') return setPhase({ kind: 'message', text: NONE_TEXT[reading.reason], manual: true });
    setPhase({ kind: 'idle' });
    const payload = reading.label;
    const { profile } = useSkinPassStore.getState();
    let alternatives: Inspection['alternatives'] = [];
    try {
      const result = analyzeFoodSkinLoad(payload, profile);
      alternatives = suggestAlternativeIds(payload.productName, result).flatMap((pid) => PRODUCTS.find((p) => p.id === pid) ?? []);
    } catch (error) {
      if (!(error instanceof InsufficientLabelDataError)) throw error;
    }
    onInspect({ key: `photo-${id}-${Date.now()}`, payload, alternatives, sourceNote: LABEL_NOTE, freshness: null, product: null, byBarcode: false });
  }

  function pick(source: PhotoSource) {
    if (!status.ready) return;
    // 같은 업체에 동의했으면 바로 고른다. 업체가 바뀌었으면 다시 묻는다.
    if (consent?.vendor === status.vendor) (source === 'camera' ? camera : album).current?.click();
    else setAsking(source);
  }
  function openExample(e: PhotoExample) {
    track('photo_example');
    setExample(e);
  }
  const closeResult = () => { drop(); setPhase({ kind: 'idle' }); };

  const sheets = (
    <>
      {example && <PhotoResultSheet key={example.id} reading={example.reading} photo={null} example onClose={() => setExample(null)} />}
      {phase.kind === 'meal' && (
        <PhotoResultSheet reading={phase.reading} photo={photo} onClose={closeResult} onRetake={closeResult}
          onManual={() => { closeResult(); setManual(true); }} />
      )}
      {asking && status.ready && (
        <PhotoConsentSheet vendor={status.vendor} minAge={status.minAge} source={asking} onClose={() => setAsking(null)}
          onFile={(file) => { setAsking(null); void send(file); }} />
      )}
      {manual && <ManualLogSheet onClose={() => setManual(false)} />}
    </>
  );

  if (!status.ready) {
    return (
      <div className="space-y-4 px-5 py-5">
        <section aria-labelledby="photo-soon-title" className="card p-5">
          <h2 id="photo-soon-title" className="text-lg font-bold">음식 사진 읽기는 준비 중입니다</h2>
          <p className="mt-1 text-sm text-ink-secondary">준비되면 사진 한 장으로 음식 이름, 피하는 것, 칼로리를 보여 드립니다. 어떻게 보이는지 예시를 먼저 볼 수 있습니다.</p>
        </section>
        <Examples onOpen={openExample} />
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onBarcode} className="btn-primary min-h-12 flex-1 basis-[min(100%,9rem)] px-4">바코드로 찾기</button>
          <button type="button" onClick={onSearch} className="btn-secondary min-h-12 flex-1 basis-[min(100%,9rem)] px-4">이름으로 찾기</button>
          <button type="button" onClick={() => setManual(true)} className="btn-secondary min-h-12 flex-1 basis-[min(100%,9rem)] px-4">직접 기록</button>
        </div>
        {sheets}
      </div>
    );
  }

  return (
    <div className="space-y-4 px-5 py-5">
      {phase.kind === 'reading' ? (
        <section aria-label="사진 읽는 중" className="card flex flex-col items-center gap-3 p-5 text-center">
          {photo && <img src={photo} alt="찍은 사진" className="max-h-64 w-full rounded-[var(--radius-control)] object-contain" />}
          <p role="status" className="font-semibold">사진을 읽고 있습니다</p>
          <button type="button" onClick={() => { drop(); setPhase({ kind: 'idle' }); }} className="btn-secondary min-h-12 w-full">취소</button>
        </section>
      ) : (
        <>
          <section aria-labelledby="photo-title" className="card p-5">
            <h2 id="photo-title" className="text-lg font-bold">음식 사진으로 알아보기</h2>
            <p className="mt-1 text-sm text-ink-secondary">그릇 전체가 나오게, 밝은 곳에서 위에서 비스듬히 찍어 주세요.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" onClick={() => pick('camera')} className="btn-primary min-h-12 flex-1 basis-[min(100%,9rem)] px-4">음식 사진 찍기</button>
              <button type="button" onClick={() => pick('album')} className="btn-secondary min-h-12 flex-1 basis-[min(100%,9rem)] px-4">앨범에서 고르기</button>
            </div>
            <p className="mt-3 text-xs text-ink-muted">사진은 {status.vendor}로 보내 읽고, 스킨패스에는 저장하지 않습니다.</p>
          </section>
          {phase.kind === 'message' && (
            <div role="alert" className="rounded-[var(--radius-control)] border border-hairline bg-surface px-4 py-3 text-sm">
              <p className="font-semibold">{phase.text}</p>
              {phase.manual && <button type="button" onClick={() => setManual(true)} className="mt-1 min-h-11 font-semibold underline underline-offset-4">직접 기록</button>}
            </div>
          )}
          <details>
            <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold underline underline-offset-4">예시 보기</summary>
            <div className="mt-2"><Examples onOpen={openExample} /></div>
          </details>
        </>
      )}
      {/* 동의한 기기에서만 누른다(pick). 동의 창에는 따로 입력이 있다. */}
      <PhotoInput ref={camera} source="camera" onFile={(file) => void send(file)} />
      <PhotoInput ref={album} source="album" onFile={(file) => void send(file)} />
      {sheets}
    </div>
  );
}
