/**
 * 모달 창의 공통 틀. 새 창은 이것을 써야 ESC 닫기, 뒤로 가기로 닫기, 포커스 되돌리기, 중요한 알림 표시가 함께 동작한다.
 */

import { useEffect, useRef, type ReactNode } from 'react';
import { trackSheet } from '../../lib/sheetHistory.ts';
import { ImportantNotice } from './Toast.tsx';

/** 네이티브 dialog: ESC 닫기, 포커스 가두기, 배경 비활성화를 브라우저가 처리한다. */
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
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <ImportantNotice />
      {children}
    </dialog>
  );
}
