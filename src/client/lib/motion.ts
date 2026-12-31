/**
 * 스크립트로 움직이는 곳(ui/Sheet.tsx의 끌기와 닫힘, ui/LoadDrop.tsx의 출렁임)이 함께 쓰는 것.
 * 나머지 움직임은 모두 index.css에 있다.
 */

/** 움직여도 되는지. 움직임 줄이기를 켰거나 Web Animations가 없으면(jsdom) false이고, 부르는 쪽은 바로 마지막 모습을 보인다. */
export const canMove = (): boolean =>
  typeof Element !== 'undefined' && typeof Element.prototype.animate === 'function'
  && !(typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);

/** index.css의 스프링 곡선. linear()를 모르는 브라우저에서는 index.css가 정한 대신 쓰는 곡선이 온다. */
export const spring = (name: '--spring' | '--spring-soft' = '--spring'): string =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || 'ease-out';
