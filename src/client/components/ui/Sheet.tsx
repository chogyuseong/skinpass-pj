/**
 * 모달 창의 공통 틀. 새 창은 이것을 써야 ESC 닫기, 뒤로 가기로 닫기, 포커스 되돌리기, 중요한 알림 표시가 함께 동작한다.
 */

import { useEffect, useRef, type ReactNode } from 'react';
import { trackSheet } from '../../lib/sheetHistory.ts';
import { ImportantNotice } from './Toast.tsx';

// 창 바깥을 눌러 닫는 것은 브라우저 기능(closedby="any")에 맡긴다. 이 기능이 없는 브라우저(Safari)에서만 직접 처리한다.
const NATIVE_LIGHT_DISMISS = typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype;

/** 네이티브 dialog: ESC 닫기, 포커스 가두기, 배경 비활성화, 바깥을 눌러 닫기를 브라우저가 처리한다. */
export function Sheet({ label, top = false, onClose, children }: { label: string; top?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  // onClose는 렌더링마다 새로 만들어질 수 있으므로 ref에 담아, 뒤로 가기 때 항상 최신 것을 부른다.
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog?.showModal();
    // 휴대폰의 뒤로 가기가 앱을 벗어나지 않고 이 창을 닫게 한다(lib/sheetHistory.ts).
    const untrack = trackSheet(() => closeRef.current());
    return () => {
      untrack();
      dialog?.close();
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={`sheet ${top ? 'sheet-top' : ''}`}
      // closedby는 아직 React의 타입에 없어서 펼쳐서 넣는다. ESC, 바깥 누르기, 안드로이드의 뒤로 가기가 모두 cancel로 들어온다.
      {...{ closedby: 'any' }}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={NATIVE_LIGHT_DISMISS ? undefined : (e) => {
        // 대상이 dialog 자신이어도 창 안쪽의 빈 곳(여백)일 수 있으므로, 누른 자리가 창 밖인지 좌표로 확인한다.
        if (e.target !== e.currentTarget) return;
        const box = e.currentTarget.getBoundingClientRect();
        const inside = box.top <= e.clientY && e.clientY <= box.bottom && box.left <= e.clientX && e.clientX <= box.right;
        if (!inside) onClose();
      }}
    >
      <ImportantNotice />
      {children}
    </dialog>
  );
}
