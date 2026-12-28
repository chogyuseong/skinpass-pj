/**
 * 피부 사진 비교 창(2026-12-28 음식 사진, 설계 7절). 왼쪽·오른쪽 날짜를 골라 나란히 본다(처음 값은 첫 사진과 마지막 사진).
 * - 점수, 판정, 화살표, "좋아졌다/나빠졌다" 같은 말이 없다. 빛과 각도에 따라 달라 보일 수 있다고만 적는다.
 * - 사진이 한 장뿐이면(카드의 "사진 보기") 그 한 장만 보인다.
 * - 사진마다 "이 사진 저장"(내려받기)과 "지우기"(한 번 더 묻는다). 사진은 저장된 방향 그대로 보인다.
 * - 글자를 키우면(200%) 날짜가 잘리지 않게 위아래로 쌓인다.
 * - 만든 object URL은 날짜를 바꾸거나 창을 닫을 때 거둔다.
 * 확인할 테스트: tests/skinPhotoCard.test.tsx
 */

import { X } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { dayLabel } from '../../lib/format.ts';
import { photoBlob, type SkinPhoto } from '../../lib/skinPhotos.ts';
import { Sheet } from '../ui/Sheet.tsx';

function Side({ photos, day, onDay, onDelete, label }: {
  photos: readonly SkinPhoto[]; day: string; onDay: (d: string) => void; onDelete: (d: string) => void; label: string;
}) {
  const id = useId();
  const photo = photos.find((p) => p.day === day) ?? null;
  const [url, setUrl] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!photo) return setUrl(null);
    const next = URL.createObjectURL(photoBlob(photo));
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [photo]);
  useEffect(() => setAsking(false), [day]);
  return (
    <div className="min-w-0 space-y-2">
      <label htmlFor={id} className="sr-only">{label} 사진 날짜</label>
      <select id={id} value={day} onChange={(e) => onDay(e.target.value)} className="h-11 w-full rounded-[var(--radius-control)] border border-hairline bg-surface px-2">
        {photos.map((p) => <option key={p.day} value={p.day}>{p.day}</option>)}
      </select>
      {url && <img src={url} alt={`${dayLabel(day)} 피부 사진`} className="aspect-[3/4] w-full rounded-[var(--radius-control)] bg-canvas object-cover" />}
      {asking ? (
        <div className="space-y-1 text-sm">
          <p className="font-semibold">이 사진을 지울까요?</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setAsking(false)} className="btn-secondary min-h-11 flex-1 px-3">취소</button>
            <button type="button" onClick={() => onDelete(day)} className="min-h-11 flex-1 rounded-[var(--radius-control)] bg-high px-3 font-semibold text-white">지우기</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {url && <a href={url} download={`skinpass-skin-${day}.jpg`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">이 사진 저장</a>}
          <button type="button" onClick={() => setAsking(true)} className="min-h-11 font-semibold underline underline-offset-4">지우기</button>
        </div>
      )}
    </div>
  );
}

export function SkinPhotoCompare({ photos, onClose, onDelete }: { photos: readonly SkinPhoto[]; onClose: () => void; onDelete: (day: string) => void }) {
  const first = photos[0]?.day ?? '';
  const lastDay = photos.at(-1)?.day ?? '';
  const [left, setLeft] = useState(first);
  const [right, setRight] = useState(lastDay);
  // 지운 날을 고르고 있었으면 남은 첫·마지막 사진으로 옮긴다.
  const single = photos.length === 1;
  const title = single ? '피부 사진' : '피부 사진 비교';
  const has = (d: string) => photos.some((p) => p.day === d);
  const shownLeft = has(left) ? left : first;
  const shownRight = has(right) ? right : lastDay;
  return (
    <Sheet label={title} onClose={onClose}>
      <div className="space-y-4 px-5 pb-[calc(16px+env(safe-area-inset-bottom))] pt-1">
        <div className="flex items-start justify-between gap-4">
          <h2 className="pt-2 text-lg font-semibold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="닫기" className="-mr-3 grid size-11 shrink-0 place-items-center"><X size={20} strokeWidth={1.5} /></button>
        </div>
        {!single && <p className="text-sm text-ink-secondary">빛과 각도에 따라 달라 보일 수 있습니다.</p>}
        <div className={single ? 'mx-auto max-w-72' : 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-3'}>
          <Side photos={photos} day={shownLeft} onDay={setLeft} onDelete={onDelete} label={single ? '피부' : '왼쪽'} />
          {!single && <Side photos={photos} day={shownRight} onDay={setRight} onDelete={onDelete} label="오른쪽" />}
        </div>
      </div>
    </Sheet>
  );
}
