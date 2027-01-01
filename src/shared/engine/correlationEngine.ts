/**
 * 식단과 피부 상태의 관계를 찾는 엔진. 트러블은 음식을 먹고 24~72시간 뒤에 나타난다는 가정으로 비교한다.
 *
 * - 원인을 확정하지 않는다. 표본이 적거나 차이가 작으면 significant를 false로 둔다.
 * - 기준값은 바로 아래 상수로 조정한다. 낮추면 우연한 차이를 원인처럼 보여줄 수 있다.
 *   2026-12-21까지는 체크인 3번부터 차이의 크기만 봤는데, 식단과 피부가 무관한 가상 기록에서도 열에 서너 번은 트리거를 띄웠다.
 *   그래서 체크인을 14번으로 늘리고 "우연으로도 이만큼 나오는가"(순열 검정, chanceOf)를 더했다.
 * - 기록이 없는 구간은 0점이 아니라 제외한다. 기록을 빼먹은 날을 깨끗한 날로 오해하지 않기 위해서다.
 *   직접 기록에서 "잘 모르겠음"을 고른 기록(ConsumptionLog.unknown, QA-25 2027-01-01)도 없는 기록처럼 뺀다. 점수가 0이라 그대로 두면 적게 먹은 날로 셈이 된다.
 * - 예시 기록으로 만든 리포트(options.example)는 문장을 "예시 기록에서는"으로 시작한다(QA-30). 진짜 기록은 "내 기록에서는"이다.
 * - 같은 기록이면 항상 같은 결과를 낸다. Math.random을 쓰지 않고, 체크인은 시각 순으로 정렬해 저장된 순서에 기대지 않는다.
 * - 문구는 배수 대신 횟수로, 원인이 아니라 관찰로 적는다("더 잦았습니다").
 * 확인할 테스트: tests/correlationEngine.test.ts(우연히 트리거가 뜨는 비율도 잰다)
 */

import { AXIS_KEYS, AXIS_LABEL, type AxisKey, type AxisScores, type ConsumptionLog, type SkinCheckin, type SkinStatus } from '../types/domain.ts';

const HOUR = 3_600_000;
// 분석을 시작하는 데 필요한 최소 체크인 수
export const MIN_CHECKINS = 14;
// 24~72시간 전은 이틀이므로 합을 2로 나눠 하루 평균을 낸다.
const WINDOW_DAYS = 2;
// 트러블과 맑은 날이 각각 이만큼은 있어야 트리거 후보로 보여준다.
export const MIN_GROUP_SIZE = 4;
// 두 집단의 하루 평균 차이가 이만큼은 나야 한다.
const MIN_DELTA = 5;
// 많이 먹은 날의 트러블 빈도가 적게 먹은 날의 몇 배 이상이어야 하는지
const MIN_RISK_RATIO = 1.5;
// 순열 검정: 트러블 표식을 이만큼 섞어 보고, 우연히 이 정도 차이가 날 비율이 MAX_CHANCE 이하일 때만 보여준다.
const SHUFFLES = 2000;
const MAX_CHANCE = 0.02;
// 소수 계산의 끝자리 차이로 결과가 바뀌지 않게 두는 여유
const EPSILON = 1e-9;

// 트러블로 세는 상태. 홍조는 원인이 다양해 비교에서 뺀다. 유제품 쉬기의 전후 비교(dairyBreak.ts)도 같은 것을 쓴다.
export const FLARE: readonly SkinStatus[] = ['INFLAMED_ACNE', 'OILY_CONGESTED'];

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

type Intake = Pick<ConsumptionLog, 'consumedAt' | 'axes' | 'unknown'>;
interface Timed { at: number; axes: AxisScores }

// "잘 모르겠음" 기록(unknown)은 여기서 뺀다. 그 기록만 있는 구간은 기록이 없는 구간(null)이 된다.
const byTime = (logs: readonly Intake[]): Timed[] =>
  logs.filter((l) => l.unknown !== true).map(({ consumedAt, axes }) => ({ at: Date.parse(consumedAt), axes })).filter((l) => !Number.isNaN(l.at)).sort((a, b) => a.at - b.at);

// 시각 순으로 정렬한 기록에서 at 이후(at 포함) 첫 번째 위치
function firstFrom(sorted: readonly Timed[], at: number): number {
  let [low, high] = [0, sorted.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle]!.at < at) low = middle + 1;
    else high = middle;
  }
  return low;
}

// 기록이 많아도 느려지지 않도록 정렬한 기록에서 구간만 찾아 더한다.
function loadBefore(sorted: readonly Timed[], checkedAt: number): AxisScores | null {
  const sum: AxisScores = { dairy: 0, sugar: 0, carb: 0, fat: 0 };
  let count = 0;
  for (let i = firstFrom(sorted, checkedAt - 72 * HOUR); i < sorted.length && sorted[i]!.at <= checkedAt - 24 * HOUR; i++, count++) {
    for (const axis of AXIS_KEYS) sum[axis] += sorted[i]!.axes[axis];
  }
  if (count === 0) return null;
  for (const axis of AXIS_KEYS) sum[axis] /= WINDOW_DAYS;
  return sum;
}

/** 체크인 시각 기준 72~24시간 전(양 끝 포함)의 일평균 부하. 기록이 없으면 0이 아니라 null. */
export const averageLoadInWindow = (logs: readonly ConsumptionLog[], checkedAt: string): AxisScores | null =>
  loadBefore(byTime(logs), Date.parse(checkedAt));

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const round1 = (n: number) => Math.round(n * 10) / 10;
// 받침이 있으면 앞의 조사, 없으면 뒤의 조사를 붙인다("유제품을", "당류를").
const withJosa = (word: string, [closed, open]: readonly [string, string]) => word + ((word.charCodeAt(word.length - 1) - 0xac00) % 28 > 0 ? closed : open);

interface Sample { at: number; flare: boolean; load: AxisScores }

// 한 축을 비교한다. 전체 평균보다 많이 먹은 날(high)과 나머지(low)의 트러블 빈도를 센다.
// 여기서는 차이의 크기만 본다. 우연인지는 analyzeCorrelation이 chanceOf로 한 번 더 거른다.
function compareAxis(axis: AxisKey, samples: Sample[]) {
  const flares = samples.filter((s) => s.flare);
  const clears = samples.filter((s) => !s.flare);
  const threshold = mean(samples.map((s) => s.load[axis])) + EPSILON;
  const high = samples.filter((s) => s.load[axis] > threshold);
  const low = samples.filter((s) => s.load[axis] <= threshold);
  const highFlares = high.filter((s) => s.flare).length;
  const lowFlares = low.filter((s) => s.flare).length;
  const flareAverage = mean(flares.map((s) => s.load[axis]));
  const clearAverage = mean(clears.map((s) => s.load[axis]));
  const delta = flareAverage - clearAverage;
  // 적게 먹은 날에 트러블이 0번이면 배수를 계산할 수 없다(0으로 나눔).
  const riskRatio = high.length > 0 && lowFlares > 0 ? highFlares / high.length / (lowFlares / low.length) : null;
  const elevated = riskRatio === null ? highFlares > 0 && lowFlares === 0 : riskRatio >= MIN_RISK_RATIO - EPSILON;
  return {
    axis, flareAverage, clearAverage, delta, riskRatio, highFlares, highTotal: high.length, lowFlares, lowTotal: low.length,
    large: flares.length >= MIN_GROUP_SIZE && clears.length >= MIN_GROUP_SIZE && delta >= MIN_DELTA - EPSILON && elevated,
  };
}

// 시드가 같으면 항상 같은 순서로 0 이상 1 미만의 수를 내는 작은 난수(mulberry32)
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/**
 * 축마다 "식단과 피부가 무관해도 이만큼 차이가 날 비율"(순열 검정의 p값)을 구한다.
 *
 * 어느 날이 트러블이었는지를 무작위로 섞고, 트러블 날의 부하 합이 실제만큼 커지는 횟수를 센다.
 * 네 축을 한꺼번에 보면 그중 하나가 우연히 커 보이기 쉬우므로, 섞을 때마다 네 축의 최댓값과 비교한다(max-statistic).
 * 축마다 점수의 폭이 달라 평균 0, 표준편차 1로 맞춘 값을 쓴다. 늘 같은 값인 축은 0으로 둔다.
 */
function chanceOf(samples: readonly Sample[]): AxisScores {
  const n = samples.length;
  const columns = AXIS_KEYS.map((axis) => {
    const values = samples.map((s) => s.load[axis]);
    const center = mean(values);
    const deviation = Math.sqrt(mean(values.map((v) => (v - center) ** 2)));
    return Float64Array.from(values, (v) => (deviation > EPSILON ? (v - center) / deviation : 0));
  });
  const observed = columns.map((column) => samples.reduce((sum, s, i) => (s.flare ? sum + column[i]! : sum), 0));
  const flareCount = samples.filter((s) => s.flare).length;
  const random = seededRandom(20_261_221);
  const order = Uint32Array.from({ length: n }, (_, i) => i);
  const reached = columns.map(() => 0);
  for (let round = 0; round < SHUFFLES; round++) {
    // 앞의 flareCount개만 섞으면 그 자리가 무작위로 고른 트러블 날이 된다.
    for (let i = 0; i < flareCount; i++) {
      const j = i + Math.floor(random() * (n - i));
      const picked = order[j]!;
      order[j] = order[i]!;
      order[i] = picked;
    }
    let highest = -Infinity;
    for (const column of columns) {
      let sum = 0;
      for (let i = 0; i < flareCount; i++) sum += column[order[i]!]!;
      if (sum > highest) highest = sum;
    }
    observed.forEach((value, k) => { if (highest >= value - EPSILON) reached[k]!++; });
  }
  const chance = (k: number) => (reached[k]! + 1) / (SHUFFLES + 1);
  return Object.fromEntries(AXIS_KEYS.map((axis, k) => [axis, chance(k)])) as AxisScores;
}

function toInsight({ large, ...c }: ReturnType<typeof compareAxis>, chance: AxisScores | null, example: boolean): AxisInsight {
  const significant = large && chance !== null && chance[c.axis] <= MAX_CHANCE;
  const label = AXIS_LABEL[c.axis];
  return {
    ...c, flareAverage: round1(c.flareAverage), clearAverage: round1(c.clearAverage), delta: round1(c.delta),
    riskRatio: c.riskRatio === null ? null : round1(c.riskRatio),
    significant,
    message: significant
      ? `${example ? '예시 기록' : '내 기록'}에서는 ${withJosa(label, ['을', '를'])} 많이 먹은 날의 1~3일 뒤에 트러블이 더 잦았습니다(${c.highTotal}번 중 ${c.highFlares}번, 적게 먹은 날은 ${c.lowTotal}번 중 ${c.lowFlares}번)`
      : `${withJosa(label, ['과', '와'])} 피부 트러블 사이에 아직 뚜렷한 차이가 보이지 않습니다`,
  };
}

// 입구. 체크인이 부족하면 ready가 false, 한쪽 집단이 없으면 insights가 빈 배열이다.
// example: 예시 기록(client/lib/previewData.ts)으로 만든 리포트면 true. 문장만 바뀌고 계산은 같다.
export function analyzeCorrelation(
  logs: readonly ConsumptionLog[],
  checkins: readonly SkinCheckin[],
  { example = false }: { example?: boolean } = {},
): CorrelationReport {
  if (checkins.length < MIN_CHECKINS) {
    return { ready: false, remainingCheckins: MIN_CHECKINS - checkins.length, insights: [], topTrigger: null, flareCount: 0, clearCount: 0 };
  }
  const sorted = byTime(logs);
  const samples: Sample[] = [];
  for (const { status, checkedAt } of checkins) {
    const flare = FLARE.includes(status);
    if (!flare && status !== 'CLEAR') continue; // 홍조는 어느 쪽에도 넣지 않는다.
    const at = Date.parse(checkedAt);
    const load = loadBefore(sorted, at);
    if (load) samples.push({ at, flare, load });
  }
  // 시각이 같으면 부하는 같으므로, 트러블 여부로만 순서를 정하면 저장된 순서와 상관없이 같은 배열이 된다.
  samples.sort((a, b) => a.at - b.at || Number(a.flare) - Number(b.flare));
  const flareCount = samples.filter((s) => s.flare).length;
  const clearCount = samples.length - flareCount;
  const compared = flareCount > 0 && clearCount > 0 ? AXIS_KEYS.map((axis) => compareAxis(axis, samples)) : [];
  // 차이가 큰 축이 하나도 없으면 결과가 이미 정해졌으므로 섞어 보지 않는다.
  const chance = compared.some((c) => c.large) ? chanceOf(samples) : null;
  const insights = compared.sort((a, b) => b.delta - a.delta).map((c) => toInsight(c, chance, example));
  const topTrigger = insights.find((i) => i.significant) ?? null;
  return { ready: true, remainingCheckins: 0, insights, topTrigger, flareCount, clearCount };
}
