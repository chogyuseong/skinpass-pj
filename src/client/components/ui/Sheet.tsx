import { useEffect, useRef, type ReactNode } from 'react';
import { ImportantNotice } from './Toast.tsx';

/** 네이티브 dialog: ESC 닫기, 포커스 가두기, 배경 비활성화를 브라우저가 처리한다. */
export function Sheet({ label, top = false, onClose, children }: { label: string; top?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog?.showModal();
    return () => {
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
