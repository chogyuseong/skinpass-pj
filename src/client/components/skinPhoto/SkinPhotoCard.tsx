/**
 * 피부 로그의 "피부 사진" 카드(2026-12-28 음식 사진, 설계 7절). 아침 체크인 아래에 둔다.
 * - 사진이 없으면 쓰는 법을, 있으면 장 수와 마지막 날을 보인다. 마지막 사진이 7일 넘게 지났으면 며칠 전인지 알린다.
 * - 카드에는 얼굴 사진을 바로 보이지 않는다(옆 사람이 볼 수 있다). 사진은 비교 창에서만 보인다.
 * - IndexedDB를 열 수 없는 브라우저에서는 저장할 수 없다고만 알리고 앱을 멈추지 않는다.
 * - 버튼: 사진 찍기, 두 장부터 비교하기(한 장이면 사진 보기. 한 장도 보고 지울 수 있어야 한다). 점수나 판정은 없다.
 * 확인할 테스트: tests/skinPhotoCard.test.tsx
 */

import { useCallback, useEffect, useState } from 'react';
import { dayLabel } from '../../lib/format.ts';
import { deleteSkinPhoto, listSkinPhotos, type SkinPhoto } from '../../lib/skinPhotos.ts';
import { useToday } from '../../lib/useToday.ts';
import { useSkinPassStore } from '../../store/useSkinPassStore.ts';
import { SkinPhotoCapture } from './SkinPhotoCapture.tsx';
import { SkinPhotoCompare } from './SkinPhotoCompare.tsx';

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
/** 이만큼 지나면 마지막 사진이 며칠 전인지 알린다. 주에 한 번 찍는 것을 권해서다. */
const REMIND_AFTER_DAYS = 7;

export function SkinPhotoCard() {
  const todayKey = useToday();
  const showToast = useSkinPassStore((s) => s.showToast);
  const [photos, setPhotos] = useState<SkinPhoto[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [open, setOpen] = useState<'capture' | 'compare' | null>(null);
  const load = useCallback(async () => {
    try {
      setPhotos(await listSkinPhotos());
    } catch {
      setUnavailable(true);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const last = photos?.at(-1) ?? null;
  const ago = last ? daysBetween(last.day, todayKey) : 0;
  async function remove(day: string) {
    try {
      await deleteSkinPhoto(day);
      showToast('사진을 지웠습니다');
    } catch {
      showToast('사진을 지우지 못했습니다');
    }
    const next = await listSkinPhotos().catch(() => null);
    if (next) setPhotos(next);
    if (!next || next.length === 0) setOpen(null);
  }
  return (
    <section aria-labelledby="skin-photo-title" className="card p-5">
      <h2 id="skin-photo-title" className="font-semibold">피부 사진</h2>
      {unavailable ? (
        <p className="mt-1 text-sm text-ink-secondary">이 브라우저에서는 사진을 저장할 수 없습니다.</p>
      ) : (
        <>
          {photos && photos.length > 0 && last ? (
            <p className="mt-1 text-sm text-ink-secondary">
              사진 {photos.length}장 · 마지막 {dayLabel(last.day)}
              {ago >= REMIND_AFTER_DAYS && <span className="block font-semibold text-ink">마지막 사진이 {ago}일 전입니다</span>}
            </p>
          ) : (
            <p className="mt-1 text-sm text-ink-secondary">일주일에 한 번 같은 각도로 찍어 두면 나란히 비교할 수 있습니다. 사진은 이 기기에만 저장됩니다.</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={photos === null} onClick={() => setOpen('capture')} className="btn-secondary min-h-12 flex-1 basis-[min(100%,9rem)] px-4">사진 찍기</button>
            {photos && photos.length > 0 && <button type="button" onClick={() => setOpen('compare')} className="btn-secondary min-h-12 flex-1 basis-[min(100%,9rem)] px-4">{photos.length >= 2 ? '비교하기' : '사진 보기'}</button>}
          </div>
        </>
      )}
      {open === 'capture' && photos && (
        <SkinPhotoCapture photos={photos} todayKey={todayKey} onClose={() => setOpen(null)}
          onSaved={() => {
            setOpen(null);
            showToast('피부 사진을 저장했습니다');
            void load();
          }} />
      )}
      {open === 'compare' && photos && <SkinPhotoCompare photos={photos} onClose={() => setOpen(null)} onDelete={(day) => void remove(day)} />}
    </section>
  );
}
