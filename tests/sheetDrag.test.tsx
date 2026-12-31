// @vitest-environment jsdom
// 창의 손잡이를 끌어 닫기(2026-12-31). 움직이는 모습은 실제 브라우저로 확인하고, 여기서는 언제 닫히는지를 지킨다.
// 함께 볼 코드: src/client/components/ui/Sheet.tsx, src/client/components/ui/Segments.tsx
import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { PortionPicker } from '../src/client/components/ui/PortionPicker.tsx';
import { Sheet } from '../src/client/components/ui/Sheet.tsx';

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  Element.prototype.setPointerCapture = () => {};
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(600);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const send = (el: Element, type: 'pointerDown' | 'pointerMove' | 'pointerUp', clientY: number, at: number) => {
  const event = createEvent[type](el);
  Object.defineProperties(event, { clientY: { value: clientY }, button: { value: 0 }, pointerId: { value: 1 }, timeStamp: { value: at } });
  fireEvent(el, event);
};
function drag(steps: [y: number, at: number][]) {
  const onClose = vi.fn();
  render(<Sheet label="시험 창" onClose={onClose}>내용</Sheet>);
  const grip = document.querySelector('.sheet-grip')!;
  send(grip, 'pointerDown', 0, 0);
  for (const [y, at] of steps) send(grip, 'pointerMove', y, at);
  const [y, at] = steps.at(-1)!;
  send(grip, 'pointerUp', y, at);
  return onClose;
}

it('충분히 끌어내리면 닫는다', () => expect(drag([[80, 400], [160, 800]])).toHaveBeenCalledTimes(1));
it('조금이라도 빠르게 튕겨 내리면 닫는다', () => expect(drag([[20, 20], [50, 40]])).toHaveBeenCalledTimes(1));
it('조금 천천히 끌면 닫지 않고 제자리로 돌아온다', () => {
  expect(drag([[30, 400], [60, 800]])).not.toHaveBeenCalled();
  expect(screen.getByRole('dialog').style.transform).toBe('');
});
it('위로 끌어도 닫지 않는다', () => expect(drag([[-200, 50]])).not.toHaveBeenCalled());

it('고르는 막대는 칸을 재지 못해도 고른 칸을 스스로 칠한다', () => {
  render(<PortionPicker value={1} onChange={() => {}} />);
  expect(screen.getAllByRole('button').filter((b) => b.classList.contains('segment-on')).map((b) => b.getAttribute('aria-pressed'))).toEqual(['true']);
  expect(screen.getByRole('group').dataset.ready).toBeUndefined();
});
