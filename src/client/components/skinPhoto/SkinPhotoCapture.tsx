/**
 * 피부 사진 찍기 창(2026-12-28 음식 사진, 설계 7절). 피부 로그의 피부 사진 카드(SkinPhotoCard.tsx)가 연다.
 * - 앞 카메라(useCamera의 facing 'user', 바코드는 읽지 않음). 영상은 거울처럼 좌우를 뒤집어 보이고, 저장은 뒤집지 않는다.
 *   그래서 겹쳐 보는 지난 사진(뒤집지 않고 저장됨)도 똑같이 뒤집어 겹쳐야 얼굴이 맞는다. 미리 보기는 저장된 방향 그대로다.
 * - 얼굴 자리 타원 안내선, 지난 사진이 있으면 "지난 사진 겹쳐 보기"(30% 투명도, 처음에는 켜짐).
 *   타원은 카메라가 켜졌을 때만 그린다. 꺼져 있을 때 그리면 점선이 안내 글을 가로질렀다(QA-29, 2027-01-01). 그때는 아래 안내 글도 타원을 말하지 않는다.
 * - 어두운 카메라 칸 위의 "사진 고르기"는 흰 바탕 단추(btn-secondary)다. 검은 단추(btn-primary)는 바탕과 같은 색이라 단추로 보이지 않았다(QA-29).
 * - 찍기 → 미리 보기 → 저장 / 다시 찍기. 미리 보는 동안은 카메라를 끈다. 오늘 사진이 이미 있으면 저장 전에 바꾼다고 알린다.
 * - 저장이 실패하거나 52장이 찼으면(저장 공간 부족 포함) 저장했다고 말하지 않고, 찍은 사진을 버리지 않은 채 다시 저장하거나 닫게 한다.
 * - 카메라를 쓸 수 없으면 파일 입력(capture="user")으로 고르게 한다.
 * - 창을 닫으면(이 창이 사라지면) 카메라가 꺼진다. 탭을 옮기거나 화면이 숨어도 꺼진다(useCamera). 켜는 중에 닫아도 늦게 온 영상을 끈다.
 * - 얼굴만 찍는 안내를 둔다. 점수나 판정은 없다. 만든 object URL은 닫을 때 모두 거둔다.
 * 확인할 테스트: tests/skinPhotoCard.test.tsx
 */

import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { MAX_SKIN_PHOTOS, photoBlob, saveSkinPhoto, toSkinJpeg, type SkinPhoto } from '../../lib/skinPhotos.ts';
import { track } from '../../lib/usage.ts';
import { useCamera } from '../scanner/useCamera.ts';
import { Sheet } from '../ui/Sheet.tsx';

/** 만든 object URL을 이 화면이 사라질 때 함께 거둔다. */
function useObjectUrl(blob: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) return setUrl(null);
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}

export function SkinPhotoCapture({ photos, todayKey, onClose, onSaved }: {
  photos: readonly SkinPhoto[];
  todayKey: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [shot, setShot] = useState<Blob | null>(null);
  const [overlay, setOverlay] = useState(true);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const { videoRef, state, retry } = useCamera(shot !== null, null, 'user');
  const last = photos.at(-1) ?? null;
  const lastBlob = useRef<Blob | null>(null);
  if (last && !lastBlob.current) lastBlob.current = photoBlob(last);
  const lastUrl = useObjectUrl(lastBlob.current);
  const shotUrl = useObjectUrl(shot);
  const replacing = photos.some((p) => p.day === todayKey);
  const live = state === 'live';

  async function take(source: Blob | HTMLVideoElement) {
    setProblem('');
    try {
      setShot(await toSkinJpeg(source));
    } catch {
      setProblem('사진을 만들지 못했습니다. 다시 찍어 주세요.');
    }
  }
  async function save() {
    if (!shot) return;
    setSaving(true);
    setProblem('');
    try {
      const result = await saveSkinPhoto({ day: todayKey, takenAt: new Date().toISOString(), bytes: await shot.arrayBuffer(), type: 'image/jpeg' });
      if (result === 'full') {
        setProblem(`피부 사진은 ${MAX_SKIN_PHOTOS}장까지 저장합니다. 비교하기에서 지난 사진을 지운 뒤 다시 저장해 주세요.`);
        setSaving(false);
        return;
      }
      track('skin_photo_saved');
      onSaved();
    } catch {
      // 찍은 사진(shot)은 그대로 둔다. 다시 저장하거나 닫을 수 있다.
      setProblem('사진을 저장하지 못했습니다. 기기의 저장 공간을 확인한 뒤 다시 저장해 주세요.');
      setSaving(false);
    }
  }

  return (
    <Sheet label="피부 사진 찍기" onClose={onClose}>
      <div className="space-y-4 px-5 pb-[calc(16px+env(safe-area-inset-bottom))] pt-1">
        <div className="flex items-start justify-between gap-4">
          <h2 className="pt-2 text-lg font-semibold">피부 사진 찍기</h2>
          <button type="button" onClick={onClose} aria-label="닫기" className="-mr-3 grid size-11 shrink-0 place-items-center"><X size={20} strokeWidth={1.5} /></button>
        </div>
        {shot ? (
          <>
            {shotUrl && <img src={shotUrl} alt="찍은 피부 사진 미리 보기" className="mx-auto max-h-[55vh] w-full rounded-[var(--radius-card)] object-contain" />}
            {replacing && <p className="text-sm font-semibold">오늘 찍은 사진을 바꿉니다</p>}
            {problem && <p role="alert" className="text-sm font-semibold text-high">{problem}</p>}
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={saving} onClick={() => void save()} className="btn-primary min-h-12 flex-1 basis-[min(100%,9rem)] px-4">{problem ? '다시 저장' : '저장'}</button>
              {problem
                ? <button type="button" onClick={onClose} className="btn-secondary min-h-12 flex-1 basis-[min(100%,9rem)] px-4">저장하지 않고 닫기</button>
                : <button type="button" disabled={saving} onClick={() => setShot(null)} className="btn-secondary min-h-12 flex-1 basis-[min(100%,9rem)] px-4">다시 찍기</button>}
            </div>
          </>
        ) : (
          <>
            {/* 너비를 화면 높이에 맞춰(34.5dvh, 높이로는 46dvh) 찍기 버튼이 스크롤 없이 보이게 한다. 667px 높이 휴대폰 기준. */}
            <div className="relative mx-auto aspect-[3/4] w-[min(100%,34.5dvh)] overflow-hidden rounded-[var(--radius-card)] bg-ink">
              {/* 앞 카메라는 거울처럼 보여야 자연스럽다. 저장은 뒤집지 않으므로, 겹치는 지난 사진도 같이 뒤집어야 얼굴이 맞는다. */}
              <video ref={videoRef} muted playsInline autoPlay aria-label="앞 카메라 화면" className="absolute inset-0 size-full -scale-x-100 object-cover" />
              {live && overlay && lastUrl && <img src={lastUrl} alt="" aria-hidden="true" data-overlay className="pointer-events-none absolute inset-0 size-full -scale-x-100 object-cover opacity-30" />}
              {live && <span aria-hidden="true" data-face-guide className="pointer-events-none absolute left-1/2 top-1/2 h-[70%] w-[62%] -translate-x-1/2 -translate-y-1/2 rounded-[50%] border-2 border-dashed border-white/80" />}
              {!live && (
                <div className="absolute inset-0 grid place-items-center px-6 text-center text-white">
                  {state === 'starting' ? <p>카메라를 켜고 있습니다</p> : (
                    <div>
                      <p className="font-semibold">{state === 'denied' ? '카메라 권한이 꺼져 있습니다' : '카메라를 사용할 수 없습니다'}</p>
                      <p className="mt-1 text-sm">사진을 찍어 고르거나 카메라를 다시 켜 보세요.</p>
                      <div className="mt-3 flex flex-wrap justify-center gap-2">
                        <button type="button" onClick={() => fileInput.current?.click()} className="btn-secondary min-h-11 px-4 text-sm">사진 고르기</button>
                        <button type="button" onClick={retry} className="min-h-11 px-3 text-sm font-semibold underline underline-offset-4">카메라 다시 켜기</button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
            <p className="text-sm text-ink-secondary">{live ? '얼굴만 타원 안에 들어오게' : '얼굴만 나오게'}, 밝은 곳에서 정면으로 찍어 주세요. 지난번과 같은 곳, 같은 빛에서 찍으면 비교하기 쉽습니다.</p>
            {last && (
              <label className="flex min-h-11 items-center justify-between gap-4">
                <span>지난 사진 겹쳐 보기</span>
                <input type="checkbox" role="switch" checked={overlay} onChange={(e) => setOverlay(e.target.checked)} className="size-5 shrink-0 accent-[var(--color-brand)]" />
              </label>
            )}
            {problem && <p role="alert" className="text-sm font-semibold text-high">{problem}</p>}
            <button type="button" disabled={!live} onClick={() => { if (videoRef.current) void take(videoRef.current); }} className="btn-primary h-12 w-full">찍기</button>
          </>
        )}
        <input ref={fileInput} type="file" accept="image/*" capture="user" aria-label="피부 사진 선택" tabIndex={-1} className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void take(file);
          }} />
      </div>
    </Sheet>
  );
}
