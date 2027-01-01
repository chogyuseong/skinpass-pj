import { describe, expect, it, test } from 'vitest';
import { analyzeCorrelation, averageLoadInWindow } from '../src/shared/engine/correlationEngine.ts';
import type { AxisScores, ConsumptionLog, SkinCheckin, SkinStatus } from '../src/shared/types/domain.ts';

const T0 = Date.parse('2026-11-01T08:00:00+09:00');
const HOUR = 3_600_000;
const at = (hours: number) => new Date(T0 + hours * HOUR).toISOString();
const log = (hours: number, axes: Partial<AxisScores>): ConsumptionLog => ({
  id: `l${hours}`, name: '음식', consumedAt: at(hours), totalScore: 0, axes: { dairy: 0, sugar: 0, carb: 0, fat: 0, ...axes },
});
const check = (hours: number, status: SkinStatus): SkinCheckin => ({ id: `c${hours}`, checkedAt: at(hours), status });

/** 서로 영향을 주지 않도록 200시간 간격으로 (48시간 전 식사 -> 체크인) 쌍을 만든다. */
const build = (pairs: [Partial<AxisScores>, SkinStatus][]) => ({
  logs: pairs.map(([axes], i) => log(i * 200 - 48, axes)),
  checkins: pairs.map(([, status], i) => check(i * 200, status)),
});
const analyze = (pairs: [Partial<AxisScores>, SkinStatus][]) => {
  const { logs, checkins } = build(pairs);
  return analyzeCorrelation(logs, checkins);
};

/** 같은 쌍을 n번 되풀이한다. */
const times = (n: number, pair: [Partial<AxisScores>, SkinStatus]) => Array.from({ length: n }, () => pair);

describe('콜드 스타트', () => {
  test.each([[0, 14], [1, 13], [13, 1]])('체크인 %i개면 %i개가 더 필요하다', (count, remaining) => {
    const checkins = Array.from({ length: count }, (_, i) => check(i * 24, 'CLEAR'));
    expect(analyzeCorrelation([], checkins)).toMatchObject({ ready: false, remainingCheckins: remaining, insights: [] });
  });
  it('14개부터 준비되지만 트러블 난 날이 4번보다 적으면 원인을 단정하지 않는다', () => {
    const report = analyze([...times(3, [{ dairy: 30 }, 'INFLAMED_ACNE']), ...times(11, [{}, 'CLEAR'])]);
    expect(report).toMatchObject({ ready: true, remainingCheckins: 0, topTrigger: null });
    expect(report.insights[0]).toMatchObject({ axis: 'dairy', delta: 15, significant: false });
  });
  it('맑은 날이 4번보다 적어도 단정하지 않는다', () =>
    expect(analyze([...times(11, [{ dairy: 30 }, 'INFLAMED_ACNE']), ...times(3, [{}, 'CLEAR'])]).topTrigger).toBeNull());
});

describe('24~72시간 구간', () => {
  test.each([[-72.01, false], [-72, true], [-48, true], [-24, true], [-23.99, false], [0, false], [5, false]])(
    '%f시간 전 기록 포함 여부 %s', (hours, included) =>
      expect(averageLoadInWindow([log(hours, { dairy: 20 })], at(0))?.dairy ?? null).toBe(included ? 10 : null));
  it('이틀 동안의 합을 일평균으로 만든다', () =>
    expect(averageLoadInWindow([log(-30, { sugar: 10 }), log(-60, { sugar: 30 })], at(0))).toEqual({ dairy: 0, sugar: 20, carb: 0, fat: 0 }));
  it('표기 시간대가 달라도 같은 순간으로 계산한다', () => {
    const entry = { ...log(0, { dairy: 20 }), consumedAt: '2026-10-30T08:00:00+09:00' };
    expect(averageLoadInWindow([entry], '2026-10-31T23:00:00Z')?.dairy).toBe(10);
  });
});

describe('원인 분석', () => {
  it('가장 차이가 큰 축을 1순위로 고른다', () => {
    const report = analyze([
      ...times(4, [{ dairy: 30, sugar: 10 }, 'INFLAMED_ACNE']), ...times(3, [{ dairy: 30, sugar: 10 }, 'OILY_CONGESTED']), ...times(7, [{ sugar: 10 }, 'CLEAR']),
    ]);
    expect(report.topTrigger).toMatchObject({ axis: 'dairy', flareAverage: 15, clearAverage: 0, riskRatio: null, highFlares: 7, highTotal: 7 });
    expect(report.topTrigger?.message).toContain('7번 중 7번');
    expect(report.insights.find((i) => i.axis === 'sugar')?.significant).toBe(false);
  });
  it('배수를 계산하되, 문구는 배수 대신 횟수로 말한다', () => {
    const report = analyze([
      ...times(9, [{ dairy: 30 }, 'INFLAMED_ACNE']), ...times(3, [{ dairy: 30 }, 'CLEAR']), ...times(3, [{}, 'INFLAMED_ACNE']), ...times(9, [{}, 'CLEAR']),
    ]);
    expect(report.topTrigger).toMatchObject({ axis: 'dairy', riskRatio: 3 });
    expect(report.topTrigger?.message).toBe('내 기록에서는 유제품을 많이 먹은 날의 1~3일 뒤에 트러블이 더 잦았습니다(12번 중 9번, 적게 먹은 날은 12번 중 3번)');
  });
  it('차이가 커 보여도 우연히 나올 수 있는 정도면 원인으로 꼽지 않는다', () => {
    // 배수 1.75, 차이 약 5로 크기 기준은 넘지만 14번으로는 우연과 구분할 수 없다.
    const report = analyze([
      ...times(4, [{ dairy: 40 }, 'INFLAMED_ACNE']), ...times(3, [{ dairy: 40 }, 'CLEAR']), ...times(2, [{}, 'INFLAMED_ACNE']), ...times(5, [{}, 'CLEAR']),
    ]);
    expect(report.insights[0]).toMatchObject({ axis: 'dairy', riskRatio: 2, significant: false, message: '유제품과 피부 트러블 사이에 아직 뚜렷한 차이가 보이지 않습니다' });
    expect(report.insights[0]!.delta).toBeGreaterThan(5);
    expect(report.topTrigger).toBeNull();
  });
  it('축 이름에 맞는 조사를 붙인다', () => {
    const messages = analyze([...times(7, [{ sugar: 30 }, 'INFLAMED_ACNE']), ...times(7, [{}, 'CLEAR'])]).insights.map((i) => i.message).join('\n');
    expect(messages).toContain('당류를 많이 먹은 날');
    expect(messages).toContain('흰쌀·밀가루와 피부');
    expect(messages).toContain('기름·지방과 피부');
  });
  it('맑은 날의 섭취가 더 많으면 원인으로 꼽지 않는다', () =>
    expect(analyze([...times(7, [{}, 'INFLAMED_ACNE']), ...times(7, [{ dairy: 30 }, 'CLEAR'])]).topTrigger).toBeNull());
  it('한쪽 그룹만 있으면 비교하지 않는다', () =>
    expect(analyze(times(14, [{}, 'CLEAR']))).toMatchObject({ ready: true, insights: [], topTrigger: null }));
  it('홍조는 비교에서 제외한다', () =>
    expect(analyze([...times(4, [{}, 'REDNESS']), ...times(5, [{}, 'CLEAR']), ...times(5, [{}, 'INFLAMED_ACNE'])])).toMatchObject({ flareCount: 5, clearCount: 5 }));
  it('구간에 기록이 없는 체크인은 0점이 아니라 제외한다', () => {
    const { logs, checkins } = build([...times(7, [{ dairy: 30 }, 'INFLAMED_ACNE']), ...times(7, [{}, 'CLEAR'])]);
    expect(analyzeCorrelation(logs.slice(0, 7), checkins)).toMatchObject({ ready: true, clearCount: 0, insights: [] });
  });
});

/** 고정된 시드의 난수. 시험이 돌 때마다 같은 가상 기록을 만든다. */
function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}
/** 날마다 두 끼를 먹고 아침에 체크인하는 가상 기록. flareChance는 24~72시간 전에 먹은 유제품의 합을 받아 트러블이 날 확률을 정한다. */
function diary(days: number, random: () => number, flareChance: (dairy: number) => number) {
  const points = (max: number) => (random() < 0.5 ? 0 : Math.round(random() * max));
  const logs: ConsumptionLog[] = [];
  const dairyOn = new Map<number, number>();
  for (let day = -3; day < days; day++) {
    const meals = [4, 11].map((hour) => log(day * 24 + hour, { dairy: points(29), sugar: points(35), carb: points(20), fat: points(20) }));
    logs.push(...meals);
    dairyOn.set(day, meals.reduce((sum, m) => sum + m.axes.dairy, 0));
  }
  const checkins = Array.from({ length: days }, (_, day) =>
    check(day * 24, random() < flareChance(dairyOn.get(day - 2)! + dairyOn.get(day - 3)!) ? 'INFLAMED_ACNE' : 'CLEAR'));
  return { logs, checkins };
}
const affected = (dairy: number) => (dairy > 28 ? 0.9 : 0.1);

describe('우연을 거른다', () => {
  it('같은 기록이면 결과가 같고, 저장된 순서에 기대지 않는다', () => {
    const random = seeded(3);
    const shuffle = <T,>(items: readonly T[]) => items.map((item) => [random(), item] as const).sort((a, b) => a[0] - b[0]).map(([, item]) => item);
    for (const chance of [affected, () => 0.4]) {
      const { logs, checkins } = diary(40, random, chance);
      const first = analyzeCorrelation(logs, checkins);
      expect(first.insights).toHaveLength(4);
      expect(analyzeCorrelation(logs, checkins)).toEqual(first);
      for (let i = 0; i < 5; i++) expect(analyzeCorrelation(shuffle(logs), shuffle(checkins))).toEqual(first);
    }
  });
  test.each([14, 28])('식단과 무관한 트러블이면 체크인 %i번에서 트리거가 뜨는 비율이 5%% 이하다', (days) => {
    const random = seeded(days);
    const runs = 400;
    let shown = 0;
    let compared = 0;
    for (let i = 0; i < runs; i++) {
      const { logs, checkins } = diary(days, random, () => 0.4);
      const report = analyzeCorrelation(logs, checkins);
      if (report.insights.length > 0) compared++;
      if (report.topTrigger) shown++;
    }
    expect(compared).toBeGreaterThan(runs * 0.95);
    expect(shown / runs).toBeLessThanOrEqual(0.05);
  });
  it('뚜렷한 영향은 대부분 찾아낸다', () => {
    const random = seeded(5);
    const runs = 100;
    let found = 0;
    for (let i = 0; i < runs; i++) {
      const { logs, checkins } = diary(42, random, affected);
      if (analyzeCorrelation(logs, checkins).topTrigger?.axis === 'dairy') found++;
    }
    expect(found / runs).toBeGreaterThan(0.9);
  });
  it('체크인이 2000개여도 2초 안에 끝난다', () => {
    // 영향이 있는 기록이라야 섞어 보는 단계까지 간다.
    const { logs, checkins } = diary(2000, seeded(9), affected);
    const started = performance.now();
    expect(analyzeCorrelation(logs, checkins).topTrigger?.axis).toBe('dairy');
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

// QA-25(2027-01-01): "잘 모르겠음"으로 남긴 직접 기록은 없는 기록처럼 뺀다. 0점으로 세면 적게 먹은 날로 잘못 셈이 된다.
describe('모르는 기록(QA-25)', () => {
  const unknown = (hours: number): ConsumptionLog => ({ ...log(hours, {}), id: `u${hours}`, unknown: true });
  it('구간에 모르는 기록만 있으면 기록이 없는 것과 같다', () => {
    expect(averageLoadInWindow([unknown(-30)], at(0))).toBeNull();
    expect(averageLoadInWindow([unknown(-30), log(-40, { sugar: 10 })], at(0))).toEqual({ dairy: 0, sugar: 5, carb: 0, fat: 0 });
  });
  it('모르는 기록을 더해도 분석 결과는 그 기록이 없을 때와 같다', () => {
    const { logs, checkins } = build([...times(12, [{ dairy: 30 }, 'INFLAMED_ACNE']), ...times(12, [{}, 'CLEAR'])]);
    // 맑은 날 앞에는 모르는 기록만 있는 체크인도 더한다. 0점으로 셌다면 맑은 날 표본이 늘어난다.
    const extraCheckins = [check(30_000, 'CLEAR'), check(30_200, 'CLEAR')];
    const extraLogs = [unknown(30_000 - 48), unknown(30_200 - 48), unknown(-48)];
    expect(analyzeCorrelation([...logs, ...extraLogs], [...checkins, ...extraCheckins])).toEqual(analyzeCorrelation(logs, [...checkins, ...extraCheckins]));
  });
  it('필드가 없는 예전 기록은 지금과 똑같이 센다', () => {
    const plain = log(-30, { dairy: 20 });
    expect(averageLoadInWindow([plain], at(0))?.dairy).toBe(10);
  });
});

// QA-30(2027-01-01): 예시 리포트에서도 "내 기록에서는"이라고 말했다.
describe('예시 리포트의 문장(QA-30)', () => {
  const pairs = [...times(9, [{ dairy: 30 }, 'INFLAMED_ACNE']), ...times(3, [{ dairy: 30 }, 'CLEAR']), ...times(3, [{}, 'INFLAMED_ACNE']), ...times(9, [{}, 'CLEAR'])] as [Partial<AxisScores>, SkinStatus][];
  it('예시 기록이면 "예시 기록에서는"으로 시작한다', () => {
    const { logs, checkins } = build(pairs);
    expect(analyzeCorrelation(logs, checkins, { example: true }).topTrigger?.message).toBe('예시 기록에서는 유제품을 많이 먹은 날의 1~3일 뒤에 트러블이 더 잦았습니다(12번 중 9번, 적게 먹은 날은 12번 중 3번)');
  });
  it('진짜 기록은 "내 기록에서는" 그대로다', () => {
    const { logs, checkins } = build(pairs);
    expect(analyzeCorrelation(logs, checkins).topTrigger?.message.startsWith('내 기록에서는')).toBe(true);
  });
});
