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

describe('콜드 스타트', () => {
  test.each([[0, 3], [1, 2], [2, 1]])('체크인 %i개면 %i개가 더 필요하다', (count, remaining) => {
    const checkins = Array.from({ length: count }, (_, i) => check(i * 24, 'CLEAR'));
    expect(analyzeCorrelation([], checkins)).toMatchObject({ ready: false, remainingCheckins: remaining, insights: [] });
  });
  it('3개부터 준비되지만 표본이 적으면 원인을 단정하지 않는다', () => {
    const report = analyze([[{ dairy: 30 }, 'INFLAMED_ACNE'], [{ dairy: 30 }, 'INFLAMED_ACNE'], [{}, 'CLEAR']]);
    expect(report).toMatchObject({ ready: true, remainingCheckins: 0, topTrigger: null });
    expect(report.insights[0]).toMatchObject({ axis: 'dairy', delta: 15, significant: false });
  });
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
      [{ dairy: 30, sugar: 10 }, 'INFLAMED_ACNE'], [{ dairy: 30, sugar: 10 }, 'OILY_CONGESTED'],
      [{ sugar: 10 }, 'CLEAR'], [{ sugar: 10 }, 'CLEAR'],
    ]);
    expect(report.topTrigger).toMatchObject({ axis: 'dairy', flareAverage: 15, clearAverage: 0, riskRatio: null, highFlares: 2, highTotal: 2 });
    expect(report.topTrigger?.message).toContain('2번 중 2번');
    expect(report.insights.find((i) => i.axis === 'sugar')?.significant).toBe(false);
  });
  it('배수를 계산한다', () => {
    const report = analyze([
      [{ dairy: 30 }, 'INFLAMED_ACNE'], [{ dairy: 30 }, 'INFLAMED_ACNE'], [{ dairy: 30 }, 'INFLAMED_ACNE'], [{ dairy: 30 }, 'CLEAR'],
      [{ dairy: 0 }, 'INFLAMED_ACNE'], [{ dairy: 0 }, 'CLEAR'], [{ dairy: 0 }, 'CLEAR'], [{ dairy: 0 }, 'CLEAR'],
    ]);
    expect(report.topTrigger).toMatchObject({ axis: 'dairy', riskRatio: 3 });
    expect(report.topTrigger?.message).toContain('3배');
  });
  it('맑은 날의 섭취가 더 많으면 원인으로 꼽지 않는다', () =>
    expect(analyze([[{}, 'INFLAMED_ACNE'], [{}, 'INFLAMED_ACNE'], [{ dairy: 30 }, 'CLEAR'], [{ dairy: 30 }, 'CLEAR']]).topTrigger).toBeNull());
  it('한쪽 그룹만 있으면 비교하지 않는다', () =>
    expect(analyze([[{}, 'CLEAR'], [{}, 'CLEAR'], [{}, 'CLEAR']])).toMatchObject({ ready: true, insights: [], topTrigger: null }));
  it('홍조는 비교에서 제외한다', () =>
    expect(analyze([[{}, 'REDNESS'], [{}, 'CLEAR'], [{}, 'INFLAMED_ACNE']])).toMatchObject({ flareCount: 1, clearCount: 1 }));
  it('구간에 기록이 없는 체크인은 0점이 아니라 제외한다', () => {
    const { logs, checkins } = build([[{ dairy: 30 }, 'INFLAMED_ACNE'], [{ dairy: 30 }, 'INFLAMED_ACNE'], [{}, 'CLEAR'], [{}, 'CLEAR']]);
    expect(analyzeCorrelation(logs.slice(0, 2), checkins)).toMatchObject({ clearCount: 0, insights: [] });
  });
});
