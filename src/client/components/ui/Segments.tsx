/**
 * 여럿 중 하나를 고르는 막대(먹은 양, 피부 타입, 하루 한도, 알림 시각, 스캔 갈래).
 * 고른 칸의 바탕(thumb)이 하나뿐이라, 다른 칸을 고르면 그 칸으로 미끄러진다. 움직이는 중에 또 골라도 그 자리에서 이어진다.
 * 안에는 aria-pressed를 단 버튼을 넣고 className에 segment(on)을 쓴다. 칸의 자리를 재기 전(jsdom 포함)에는 버튼이 스스로 바탕을 칠한다.
 */

import { useLayoutEffect, useRef, type HTMLAttributes } from 'react';

export const segment = (on: boolean) => `segment ${on ? 'segment-on' : ''}`;

export function Segments({ className = '', children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  const track = useRef<HTMLDivElement>(null);
  const thumb = useRef<HTMLSpanElement>(null);
  const place = () => {
    const on = track.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!track.current || !thumb.current) return;
    if (!on || on.offsetWidth === 0) { delete track.current.dataset.ready; return; }
    const { style } = thumb.current;
    style.transform = `translate(${on.offsetLeft}px, ${on.offsetTop}px)`;
    style.width = `${on.offsetWidth}px`;
    style.height = `${on.offsetHeight}px`;
    track.current.dataset.ready = '';
  };
  useLayoutEffect(place);
  // 화면을 돌리거나 글자를 키워 칸 크기가 바뀌면 다시 맞춘다.
  useLayoutEffect(() => {
    if (!track.current || typeof ResizeObserver !== 'function') return;
    const watch = new ResizeObserver(place);
    watch.observe(track.current);
    return () => watch.disconnect();
  }, []);
  return (
    <div ref={track} className={`segments ${className}`} {...rest}>
      <span ref={thumb} aria-hidden="true" className="segment-thumb" />
      {children}
    </div>
  );
}
