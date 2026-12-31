/**
 * 트러블이 난 날과 맑은 날의 부하를 비교하는 SVG 막대.
 * 색은 색각 이상에서도 구분되는지 검사한 조합이다. 바꾸면 다시 검사하고, 표로 보기와 숫자 표시를 유지한다.
 */

import { useState, type CSSProperties } from 'react';
import type { AxisInsight } from '../../../shared/engine/correlationEngine.ts';
import { AXIS_KEYS } from '../../../shared/types/domain.ts';
import { AXIS_LABEL } from '../../lib/format.ts';

// SVG 좌표: LEFT 이름 칸, WIDTH 막대 최대 길이, ROW 한 줄 높이, BAR 막대 두께
// 이름 칸은 가장 긴 축 이름("흰쌀·밀가루", 13px로 약 70)이 막대에 닿지 않는 폭이다.
const LEFT = 78;
const WIDTH = 266;
const ROW = 52;
const BAR = 12;

/** 왼쪽은 기준선에 붙이고 오른쪽 끝만 둥글린 막대 */
const bar = (y: number, w: number) => {
  const r = Math.min(4, w);
  return `M${LEFT},${y}h${w - r}a${r},${r} 0 0 1 ${r},${r}v${BAR - 2 * r}a${r},${r} 0 0 1 ${-r},${r}h${r - w}z`;
};

export function TriggerChart({ insights }: { insights: readonly AxisInsight[] }) {
  const [active, setActive] = useState<string | null>(null);
  const max = Math.max(1, ...insights.flatMap((i) => [i.flareAverage, i.clearAverage]));
  const rows = AXIS_KEYS.flatMap((axis) => insights.find((i) => i.axis === axis) ?? []);
  const series = [['flareAverage', '트러블이 난 날', 'var(--color-flare)'], ['clearAverage', '맑은 날', 'var(--color-clear-day)']] as const;
  const selected = rows.find((r) => r.axis === active);
  return (
    <figure>
      <figcaption className="text-sm">
        <span className="font-semibold">체크인 24~72시간 전 하루 평균 부하</span>
        <span className="mt-1 flex gap-4">
          {series.map(([key, label, color]) => <span key={key} className="inline-flex items-center gap-1.5 text-ink-secondary"><span className="size-2.5" style={{ background: color }} aria-hidden="true" />{label}</span>)}
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${LEFT + WIDTH + 40} ${rows.length * ROW}`} className="mt-2 w-full" aria-hidden="true">
        <line x1={LEFT} x2={LEFT} y1={0} y2={rows.length * ROW} stroke="var(--color-hairline)" />
        {rows.map((row, i) => (
          <g key={row.axis} onPointerEnter={() => setActive(row.axis)} onPointerLeave={() => setActive(null)} onClick={() => setActive(row.axis)}>
            <rect x={0} y={i * ROW} width={LEFT + WIDTH + 40} height={ROW} fill={active === row.axis ? 'var(--color-canvas)' : 'transparent'} />
            <text x={0} y={i * ROW + 30} fontSize={13} fill="var(--color-ink)">{AXIS_LABEL[row.axis]}</text>
            {series.map(([key, , color], s) => {
              const width = (row[key] / max) * WIDTH;
              const y = i * ROW + 12 + s * (BAR + 2);
              return (
                <g key={key}>
                  {/* 막대는 기준선에서 차오른다(.fill-x). SVG 안이라 기준 상자를 막대 자신으로 둔다. 숫자는 처음부터 보인다. */}
                  {width > 0 && <path d={bar(y, width)} fill={color} className="fill-x" style={{ transformBox: 'fill-box', '--d': `${(i * 2 + s) * 60}ms` } as CSSProperties} />}
                  <text x={LEFT + width + 6} y={y + 10.5} fontSize={12} fill="var(--color-ink-secondary)">{row[key]}</text>
                </g>
              );
            })}
          </g>
        ))}
      </svg>
      <p className="min-h-10 text-sm text-ink-secondary" aria-hidden="true">
        {!selected ? '항목을 누르면 트러블 횟수를 볼 수 있습니다' : `${AXIS_LABEL[selected.axis]}: 많이 먹은 날 ${selected.highTotal}번 중 ${selected.highFlares}번, 적게 먹은 날 ${selected.lowTotal}번 중 ${selected.lowFlares}번 트러블`}
      </p>
      <details className="text-sm">
        <summary className="flex min-h-11 cursor-pointer items-center underline underline-offset-4">표로 보기</summary>
        <table className="w-full">
          <thead><tr className="border-b border-hairline text-left"><th scope="col" className="py-1 font-medium">항목</th><th scope="col" className="text-right font-medium">트러블</th><th scope="col" className="text-right font-medium">맑음</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.axis} className="border-b border-hairline"><th scope="row" className="py-1 text-left font-normal">{AXIS_LABEL[r.axis]}</th><td className="text-right">{r.flareAverage}</td><td className="text-right">{r.clearAverage}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}
