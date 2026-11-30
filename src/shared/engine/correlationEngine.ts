import { AXIS_KEYS, type AxisKey, type AxisScores, type ConsumptionLog, type SkinCheckin, type SkinStatus } from '../types/domain.ts';

const HOUR = 3_600_000;
export const MIN_CHECKINS = 3;
const WINDOW_DAYS = 2;
const MIN_GROUP_SIZE = 2;
const MIN_DELTA = 5;
const MIN_RISK_RATIO = 1.5;

const FLARE: readonly SkinStatus[] = ['INFLAMED_ACNE', 'OILY_CONGESTED'];
const AXIS_LABELS: Record<AxisKey, string> = { dairy: '유제품', sugar: '정제당', carb: '정제 탄수화물', fat: '산화지방' };

export interface AxisInsight {
  axis: AxisKey;
  flareAverage: number;
  clearAverage: number;
  delta: number;
  /** 섭취량이 낮은 쪽의 트러블이 0회이면 배수를 계산할 수 없어 null */
  riskRatio: number | null;
  highFlares: number;
  highTotal: number;
  lowFlares: number;
  lowTotal: number;
  significant: boolean;
  message: string;
}

export interface CorrelationReport {
  ready: boolean;
  remainingCheckins: number;
  insights: AxisInsight[];
  topTrigger: AxisInsight | null;
  flareCount: number;
  clearCount: number;
}

/** 체크인 시각 기준 72~24시간 전(양 끝 포함)의 일평균 부하. 기록이 없으면 0이 아니라 null. */
export function averageLoadInWindow(logs: readonly ConsumptionLog[], checkedAt: string): AxisScores | null {
  const at = Date.parse(checkedAt);
  const inWindow = logs.filter((log) => {
    const t = Date.parse(log.consumedAt);
    return t >= at - 72 * HOUR && t <= at - 24 * HOUR;
  });
  if (inWindow.length === 0) return null;
  const average = (axis: AxisKey) => inWindow.reduce((sum, log) => sum + log.axes[axis], 0) / WINDOW_DAYS;
  return { dairy: average('dairy'), sugar: average('sugar'), carb: average('carb'), fat: average('fat') };
}

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const round1 = (n: number) => Math.round(n * 10) / 10;

interface Sample { flare: boolean; load: AxisScores }

function buildInsight(axis: AxisKey, samples: Sample[]): AxisInsight {
  const flares = samples.filter((s) => s.flare);
  const clears = samples.filter((s) => !s.flare);
  const threshold = mean(samples.map((s) => s.load[axis]));
  const high = samples.filter((s) => s.load[axis] > threshold);
  const low = samples.filter((s) => s.load[axis] <= threshold);
  const highFlares = high.filter((s) => s.flare).length;
  const lowFlares = low.filter((s) => s.flare).length;
  const flareAverage = mean(flares.map((s) => s.load[axis]));
  const clearAverage = mean(clears.map((s) => s.load[axis]));
  const delta = flareAverage - clearAverage;
  const riskRatio = high.length > 0 && lowFlares > 0 ? highFlares / high.length / (lowFlares / low.length) : null;
  const elevated = riskRatio === null ? highFlares > 0 && lowFlares === 0 : riskRatio >= MIN_RISK_RATIO;
  const significant =
    flares.length >= MIN_GROUP_SIZE && clears.length >= MIN_GROUP_SIZE && delta >= MIN_DELTA && elevated;
  const label = AXIS_LABELS[axis];
  const message = !significant
    ? `${label}와 피부 트러블의 뚜렷한 차이는 아직 보이지 않습니다`
    : riskRatio === null
      ? `${label} 섭취량이 높은 날 24~72시간 뒤에는 ${high.length}번 중 ${highFlares}번 트러블이 있었고, 낮은 날에는 없었습니다`
      : `${label} 섭취량이 높은 날 24~72시간 뒤 트러블 발생 빈도가 ${round1(riskRatio)}배 높았습니다`;
  return {
    axis, flareAverage: round1(flareAverage), clearAverage: round1(clearAverage), delta: round1(delta),
    riskRatio: riskRatio === null ? null : round1(riskRatio),
    highFlares, highTotal: high.length, lowFlares, lowTotal: low.length, significant, message,
  };
}

export function analyzeCorrelation(
  logs: readonly ConsumptionLog[],
  checkins: readonly SkinCheckin[],
): CorrelationReport {
  if (checkins.length < MIN_CHECKINS) {
    return { ready: false, remainingCheckins: MIN_CHECKINS - checkins.length, insights: [], topTrigger: null, flareCount: 0, clearCount: 0 };
  }
  const samples: Sample[] = [];
  for (const { status, checkedAt } of checkins) {
    const flare = FLARE.includes(status);
    if (!flare && status !== 'CLEAR') continue; // 홍조는 어느 쪽에도 넣지 않는다.
    const load = averageLoadInWindow(logs, checkedAt);
    if (load) samples.push({ flare, load });
  }
  const flareCount = samples.filter((s) => s.flare).length;
  const clearCount = samples.length - flareCount;
  const insights =
    flareCount > 0 && clearCount > 0
      ? AXIS_KEYS.map((axis) => buildInsight(axis, samples)).sort((a, b) => b.delta - a.delta)
      : [];
  const topTrigger = insights.find((i) => i.significant) ?? null;
  return { ready: true, remainingCheckins: 0, insights, topTrigger, flareCount, clearCount };
}
