/**
 * 음식 사진을 고르는 숨은 파일 입력. 버튼이 ref로 click()을 불러 연다.
 * camera는 휴대폰에서 뒤 카메라를 바로 연다(capture="environment"), album은 사진첩을 연다.
 * 고른 값은 바로 비운다. 같은 사진을 다시 골라도 change가 오게 하기 위해서다. 사진은 어디에도 저장하지 않는다.
 */

import type { Ref } from 'react';

export type PhotoSource = 'camera' | 'album';

export function PhotoInput({ ref, source, onFile }: { ref: Ref<HTMLInputElement>; source: PhotoSource; onFile: (file: File) => void }) {
  return (
    <input ref={ref} type="file" accept="image/*" {...(source === 'camera' ? { capture: 'environment' } : {})}
      aria-label={source === 'camera' ? '찍은 사진 선택' : '앨범 사진 선택'} tabIndex={-1} className="sr-only"
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (file) onFile(file);
      }} />
  );
}
