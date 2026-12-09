/**
 * 화면 아래의 짧은 알림(Toast)과, 열린 창 안에 나오는 중요한 알림(ImportantNotice).
 */

import { useEffect } from 'react';
import { useSkinPassStore } from '../../store/useSkinPassStore.ts';

/** 모달 창은 바깥 화면을 가리므로, 중요한 알림은 열린 창 안에서도 보여준다. */
export function ImportantNotice() {
  const notice = useSkinPassStore((s) => s.notice);
  const dismiss = useSkinPassStore((s) => s.dismissNotice);
  if (!notice) return null;
  return (
    <div role="alert" className="sticky top-0 z-10 flex items-center justify-between bg-high pl-4 text-sm font-semibold text-white">
      <span className="py-3">{notice}</span>
      <button type="button" onClick={dismiss} className="min-h-11 shrink-0 px-4 underline underline-offset-4">확인</button>
    </div>
  );
}

export function Toast() {
  const toast = useSkinPassStore((s) => s.toast);
  const dismiss = useSkinPassStore((s) => s.dismissToast);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(dismiss, 5000);
    return () => clearTimeout(timer);
  }, [toast, dismiss]);
  // 하단 메뉴(3.5rem) 바로 위에 1rem 띄워 둔다. px로 적으면 글자를 키운 화면에서 커진 메뉴와 겹친다.
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 mx-auto max-w-[480px] px-4">
      {toast && (
        <div className="pointer-events-auto flex items-center justify-between rounded-[var(--radius-control)] bg-ink pl-4 text-sm text-white shadow-lg">
          <span className="py-3">{toast.message}</span>
          {toast.undo && (
            <button type="button" className="min-h-11 shrink-0 whitespace-nowrap px-4 font-semibold underline underline-offset-4" onClick={() => { toast.undo?.(); dismiss(); }}>
              되돌리기
            </button>
          )}
        </div>
      )}
    </div>
  );
}
