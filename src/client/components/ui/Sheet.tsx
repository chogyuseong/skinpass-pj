/**
 * 모달 창의 공통 틀. 새 창은 이것을 써야 ESC 닫기, 뒤로 가기로 닫기, 포커스 되돌리기, 중요한 알림 표시가 함께 동작한다.
 */

import { useEffect, useLayoutEffect, useRef, type PointerEvent, type ReactNode } from 'react';
import { canMove, spring } from '../../lib/motion.ts';
import { trackSheet } from '../../lib/sheetHistory.ts';
import { ImportantNotice } from './Toast.tsx';

// 창 바깥을 눌러 닫는 것은 브라우저 기능(closedby="any")에 맡긴다. 이 기능이 없는 브라우저(Safari)에서만 직접 처리한다.
const NATIVE_LIGHT_DISMISS = typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype;

// 대상이 dialog 자신이어도 창 안쪽의 빈 곳(여백)일 수 있으므로, 누른 자리가 창 밖인지 좌표로 확인한다.
function isOutside(dialog: HTMLElement, x: number, y: number): boolean {
  const box = dialog.getBoundingClientRect();
  return !(box.top <= y && y <= box.bottom && box.left <= x && x <= box.right);
}

/**
 * 닫힌 창의 겉모습(복사본)을 지금 자리에서 내려보낸다. 창 자체는 바로 사라져, 뒤 화면을 기다리지 않고 누를 수 있다.
 * React가 창을 지우기 직전에 부르고, 정말 지워졌을 때만 보인다(개발 중 StrictMode는 효과를 두 번 돌린다).
 */
function sendAway(dialog: HTMLDialogElement, top: boolean): void {
  if (!dialog.open || !canMove()) return;
  const box = dialog.getBoundingClientRect();
  const { scrollTop } = dialog;
  const ghost = document.createElement('div');
  ghost.className = 'sheet sheet-ghost';
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  ghost.append(...[...dialog.childNodes].map((node) => node.cloneNode(true)));
  // 같은 id가 둘이 되지 않게 하고, 알림을 다시 읽지 않게 한다.
  ghost.querySelectorAll('[id], [role]').forEach((el) => { el.removeAttribute('id'); el.removeAttribute('role'); });
  Object.assign(ghost.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
  const shade = document.createElement('div');
  shade.className = 'sheet-ghost-backdrop';
  const shown = 1 - (Number(dialog.style.getPropertyValue('--drag')) || 0);
  queueMicrotask(() => {
    if (dialog.isConnected) return;
    document.body.append(shade, ghost);
    ghost.scrollTop = scrollTop;
    shade.animate([{ opacity: shown }, { opacity: 0 }], { duration: 240, easing: 'ease-out', fill: 'forwards' });
    const gone = top ? [{ opacity: 1 }, { opacity: 0, transform: 'translateY(-10px) scale(0.97)' }] : [{ transform: 'none' }, { transform: `translateY(${innerHeight - box.top + 16}px)` }];
    ghost.animate(gone, { duration: top ? 160 : 280, easing: top ? 'ease-out' : 'cubic-bezier(0.32, 0, 0.67, 0.4)', fill: 'forwards' })
      .finished.finally(() => { ghost.remove(); shade.remove(); });
  });
}

/** 손잡이를 끌면 창이 따라온다. 충분히 내렸거나 빠르게 튕기면 닫고, 아니면 제자리로 돌아온다. */
function useDragToClose(ref: { current: HTMLDialogElement | null }, close: { current: () => void }) {
  const drag = useRef<{ y: number; dy: number; at: number; speed: number } | null>(null);
  const move = (dialog: HTMLDialogElement, dy: number) => {
    dialog.style.transform = dy ? `translateY(${dy}px)` : '';
    dialog.style.setProperty('--drag', String(Math.min(0.9, Math.max(0, dy) / dialog.offsetHeight)));
  };
  const settle = (dialog: HTMLDialogElement, from: number) => {
    move(dialog, 0);
    if (from && canMove()) dialog.animate([{ transform: `translateY(${from}px)` }, { transform: 'none' }], { duration: 460, easing: spring() });
  };
  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (!ref.current || e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { y: e.clientY, dy: 0, at: e.timeStamp, speed: 0 };
      // 올라오는 움직임이 남아 있으면 그것이 끌기를 덮어쓴다.
      ref.current.style.animation = 'none';
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const d = drag.current;
      if (!d || !ref.current) return;
      const raw = e.clientY - d.y;
      // 위로는 고무줄처럼 조금만 끌려온다.
      const dy = raw > 0 ? raw : -Math.sqrt(-raw) * 1.6;
      d.speed = (dy - d.dy) / Math.max(1, e.timeStamp - d.at);
      d.dy = dy;
      d.at = e.timeStamp;
      move(ref.current, dy);
    },
    onPointerUp: () => {
      const d = drag.current;
      const dialog = ref.current;
      drag.current = null;
      if (!d || !dialog) return;
      if (d.dy > Math.min(140, dialog.offsetHeight * 0.35) || (d.dy > 24 && d.speed > 0.6)) {
        close.current();
        // 닫지 않는 창이라면 제자리로 돌려놓는다.
        setTimeout(() => { if (dialog.isConnected) settle(dialog, d.dy); }, 50);
      } else settle(dialog, d.dy);
    },
    onPointerCancel: () => {
      const d = drag.current;
      drag.current = null;
      if (d && ref.current) settle(ref.current, d.dy);
    },
  };
}

/** 네이티브 dialog: ESC 닫기, 포커스 가두기, 배경 비활성화, 바깥을 눌러 닫기를 브라우저가 처리한다. */
export function Sheet({ label, top = false, onClose, children }: { label: string; top?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  // 누르기 시작한 곳이 창 밖이었는지(대체 경로에서만 쓴다). 창 안에서 끌다가 밖에서 뗀 것은 닫지 않기 위해서다.
  const downOutside = useRef(false);
  // onClose는 렌더링마다 새로 만들어질 수 있으므로 ref에 담아, 뒤로 가기 때 항상 최신 것을 부른다.
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });
  const grip = useDragToClose(ref, closeRef);
  // 창이 화면에서 지워지기 전에 겉모습을 떠 둔다. useEffect의 정리는 지워진 뒤에 돌아 자리를 잴 수 없다.
  useLayoutEffect(() => {
    const dialog = ref.current;
    return () => { if (dialog) sendAway(dialog, top); };
  }, [top]);
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    dialog?.showModal();
    // 처음 포커스를 받을 곳을 data-autofocus로 지정할 수 있다. React의 autoFocus는 showModal보다 먼저 실행되어 여기서는 효과가 없다.
    dialog?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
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
      onPointerDown={NATIVE_LIGHT_DISMISS ? undefined : (e) => { downOutside.current = e.target === e.currentTarget && isOutside(e.currentTarget, e.clientX, e.clientY); }}
      onClick={NATIVE_LIGHT_DISMISS ? undefined : (e) => {
        // 누르기 시작한 곳과 뗀 곳이 모두 창 밖(배경)일 때만 닫는다.
        if (e.target === e.currentTarget && downOutside.current && isOutside(e.currentTarget, e.clientX, e.clientY)) onClose();
        downOutside.current = false;
      }}
    >
      {!top && <div aria-hidden="true" className="sheet-grip" {...grip} />}
      <ImportantNotice />
      {children}
    </dialog>
  );
}
