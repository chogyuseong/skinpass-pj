/**
 * 화면 아래의 짧은 알림(Toast)과, 열린 창 안에 나오는 중요한 알림(ImportantNotice).
 * 짧은 알림은 올라오며 나타난다. 중요한 알림은 움직이지 않고 바로 보인다(유제품 확인 같은 경고를 늦게 보이지 않게).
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
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 mx-auto max-w-[var(--sheet-width)] px-4">
      {toast && (
        // 알림마다 새로 그려(key) 아래에서 짧게 올라온다(.rise-in). 이어서 다른 알림이 와도 다시 움직여 바뀐 것을 알 수 있다.
        <div key={toast.id} className="rise-in pointer-events-auto flex items-center justify-between rounded-[var(--radius-control)] bg-ink pl-4 text-sm text-white shadow-lg">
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
