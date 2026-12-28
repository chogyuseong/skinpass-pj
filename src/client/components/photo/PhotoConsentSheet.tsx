/**
 * 음식 사진을 처음 보내기 전의 동의 창(2026-12-28 음식 사진). 업체가 바뀌면 다시 묻는다(store의 photoConsent.vendor와 비교, PhotoView.tsx).
 * - 업체 이름과 나이 기준(minAge)은 서버의 답(lib/photo.ts의 usePhotoStatus)에서 온다. 코드에 업체 이름을 넣지 않는다.
 * - minAge가 있으면 "만 N세 이상입니다"를 켜야 버튼이 켜진다.
 * - 파일 입력은 이 창 안에 따로 둔다. 모달 창이 열려 있으면 창 밖의 입력은 누를 수 없어서다(inert).
 * - 동의는 버튼을 누른 때가 아니라 사진을 고른 때 저장한다. 고르는 창을 닫으면 동의하지 않은 것으로 남는다.
 * 확인할 테스트: tests/photoFlow.test.tsx
 */

import { X } from 'lucide-react';
import { useRef, useState } from 'react';
import { useSkinPassStore } from '../../store/useSkinPassStore.ts';
import { Sheet } from '../ui/Sheet.tsx';
import { PhotoInput, type PhotoSource } from './PhotoInput.tsx';

export function PhotoConsentSheet({ vendor, minAge, source, onClose, onFile }: {
  vendor: string;
  minAge: number | null;
  source: PhotoSource;
  onClose: () => void;
  onFile: (file: File) => void;
}) {
  const setPhotoConsent = useSkinPassStore((s) => s.setPhotoConsent);
  const [adult, setAdult] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const lines = [
    `찍은 사진은 음식을 알아보기 위해 ${vendor}로 보냅니다. 스킨패스 서버에는 저장하지 않습니다.`,
    '사진에 든 위치 정보는 보내기 전에 지웁니다.',
    '얼굴이나 다른 사람이 나오지 않게 찍어 주세요.',
    '음식과 양은 AI가 어림한 것이라 틀릴 수 있습니다.',
  ];
  return (
    <Sheet label="사진을 보내기 전에" onClose={onClose}>
      <div className="space-y-4 px-5 pb-[calc(16px+env(safe-area-inset-bottom))] pt-1">
        <div className="flex items-start justify-between gap-4">
          <h2 className="pt-2 text-lg font-semibold">사진을 보내기 전에</h2>
          <button type="button" onClick={onClose} aria-label="닫기" className="-mr-3 grid size-11 shrink-0 place-items-center"><X size={20} strokeWidth={1.5} /></button>
        </div>
        <ul className="list-disc space-y-2 pl-5 text-ink-secondary">{lines.map((l) => <li key={l}>{l}</li>)}</ul>
        {minAge !== null && (
          <label className="flex min-h-11 items-center gap-3 font-semibold">
            <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} className="size-5 shrink-0 accent-[var(--color-brand)]" />
            만 {minAge}세 이상입니다
          </label>
        )}
        <div className="grid gap-2">
          <button type="button" data-autofocus disabled={minAge !== null && !adult} onClick={() => input.current?.click()} className="btn-primary h-12 w-full">
            {source === 'camera' ? '동의하고 사진 찍기' : '동의하고 사진 고르기'}
          </button>
          <button type="button" onClick={onClose} className="btn-secondary h-12 w-full">보내지 않기</button>
        </div>
        <PhotoInput ref={input} source={source} onFile={(file) => { setPhotoConsent(vendor); onFile(file); }} />
      </div>
    </Sheet>
  );
}
