import { describe, expect, it } from 'vitest';
import {
  BASELINE_DAYS, COMPARE_FROM_DAY, PROGRAM_DAYS, addDays, answeredDays, breakProgress, compareBreak, dairyQuestionDay, dayNumber, weekSummary,
  type DairyAnswer, type DairyBreak, type DairyDay, type DayStatus,
} from '../src/shared/engine/dairyBreak.ts';
import type { SkinStatus } from '../src/shared/types/domain.ts';

const b: DairyBreak = { startedOn: '2026-12-28' };
/** n일째(시작일이 1)의 날짜 */
const nth = (n: number) => {
  const d = new Date(Date.UTC(2026, 11, 28 + n - 1));
  return d.toISOString().slice(0, 10);
};
const ans = (n: number, answer: DairyAnswer): DairyDay => ({ day: nth(n), answer });
const skin = (n: number, status: SkinStatus): DayStatus => ({ day: nth(n), status });
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** from~to일째에 체크인을 두고, 앞의 flares일을 트러블로 둔다. */
const checkins = (from: number, to: number, flares: number) =>
  range(from, to).map((n, i) => skin(n, i < flares ? 'INFLAMED_ACNE' : 'CLEAR'));
/** 걸러 내기에 걸리지 않는 답: 평소 2~14일은 먹음, 쉬기 15~56일은 안 먹음 */
const goodAnswers = () => [...range(2, 14).map((n) => ans(n, 'ate')), ...range(15, 56).map((n) => ans(n, 'none'))];

describe('상수', () => {
  it('평소 14일, 모두 56일, 비교는 29일째부터', () => {
    expect([BASELINE_DAYS, PROGRAM_DAYS, COMPARE_FROM_DAY]).toEqual([14, 56, 29]);
  });
});

describe('dayNumber', () => {
  it('시작한 날이 1이고 앞선 날은 0 이하다', () => {
    expect(dayNumber(b, '2026-12-28')).toBe(1);
    expect(dayNumber(b, '2026-12-29')).toBe(2);
    expect(dayNumber(b, '2026-12-27')).toBe(0);
    expect(dayNumber(b, '2026-12-20')).toBe(-7);
  });
});

describe('addDays', () => {
  it('달과 해를 넘기고, 뒤로도 간다', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(addDays('2026-12-28', 0)).toBe('2026-12-28');
    expect(addDays('2026-12-28', 55)).toBe('2027-02-21');
  });
});

describe('dairyQuestionDay', () => {
  it('첫날에는 묻지 않는다(어제는 시작 전)', () => expect(dairyQuestionDay(b, '2026-12-28')).toBeNull());
  it('2일째부터 어제를 묻는다', () => expect(dairyQuestionDay(b, '2026-12-29')).toBe('2026-12-28'));
  it('57일째에는 56일째를 묻고, 58일째부터는 묻지 않는다', () => {
    expect(dairyQuestionDay(b, '2027-02-22')).toBe('2027-02-21');
    expect(dairyQuestionDay(b, '2027-02-23')).toBeNull();
  });
  it('시계가 시작일보다 뒤로 가면 묻지 않는다', () => expect(dairyQuestionDay(b, '2026-12-20')).toBeNull());
});

describe('answeredDays', () => {
  it('1~56일째의 답만 센다', () => {
    const days = [{ day: '2026-12-27', answer: 'none' as const }, ans(1, 'none'), ans(2, 'ate'), ans(56, 'little'), ans(57, 'none')];
    expect(answeredDays(b, days)).toBe(3);
    expect(answeredDays({ startedOn: '2027-06-01' }, days)).toBe(0);
  });
});

describe('breakProgress', () => {
  it.each([
    ['2026-12-28', 1, 1, 'baseline'],
    ['2027-01-10', 14, 2, 'baseline'],
    ['2027-01-11', 15, 3, 'break'],
    ['2027-02-21', 56, 8, 'break'],
    ['2027-02-22', 57, 8, 'done'],
    ['2026-12-20', 1, 1, 'baseline'],
  ] as const)('%s → %i일째 %i주 %s', (today, dn, week, phase) => {
    expect(breakProgress(b, today)).toEqual({ dayNumber: dn, week, phase });
  });

  it('끝난 뒤에도 주는 8을 넘지 않는다', () => {
    expect(breakProgress(b, '2027-06-01')).toMatchObject({ phase: 'done', week: 8 });
  });
});

describe('weekSummary', () => {
  it('답 없는 날은 어디에도 세지 않는다', () => {
    const days = [ans(2, 'ate'), ans(3, 'little'), ans(4, 'none')];
    expect(weekSummary(b, days, [], 1)).toEqual({ week: 1, answered: 3, rested: 1, ate: 2, flares: 0, checkins: 0 });
  });

  it('시작 전과 다른 주의 답은 세지 않는다', () => {
    const days = [{ day: '2026-12-27', answer: 'none' as const }, ans(8, 'none'), ans(5, 'none')];
    expect(weekSummary(b, days, [], 1)).toMatchObject({ answered: 1, rested: 1 });
    expect(weekSummary(b, days, [], 2)).toMatchObject({ answered: 1, rested: 1 });
  });

  it('홍조는 체크인에 없다', () => {
    const s = [skin(1, 'REDNESS'), skin(2, 'INFLAMED_ACNE'), skin(3, 'OILY_CONGESTED'), skin(4, 'CLEAR'), skin(9, 'INFLAMED_ACNE')];
    expect(weekSummary(b, [], s, 1)).toMatchObject({ flares: 2, checkins: 3 });
  });
});

describe('compareBreak', () => {
  const base = checkins(1, 14, 7);
  const run = (afterFlares: number, extra: DayStatus[] = []) =>
    compareBreak(b, goodAnswers(), [...base, ...extra, ...checkins(29, 56, afterFlares)]);

  it('평소 7/14, 뒤 4주 6/28 → fewer', () => {
    expect(run(6)).toEqual({ kind: 'fewer', before: { flares: 7, total: 14 }, after: { flares: 6, total: 28 } });
  });
  it('뒤 4주 14/28 → similar', () => expect(run(14).kind).toBe('similar'));
  it('뒤 4주 21/28 → more', () => expect(run(21).kind).toBe('more'));

  it('차이가 정확히 20%p면 fewer', () => {
    // 평소 7/14 = 50%, 뒤 20일 중 6일 = 30%
    const s = [...base, ...checkins(29, 48, 6)];
    expect(compareBreak(b, goodAnswers(), s)).toMatchObject({ kind: 'fewer', after: { flares: 6, total: 20 } });
  });

  it('15~28일째의 트러블은 결과를 바꾸지 않는다', () => {
    expect(run(6, checkins(15, 28, 14))).toEqual(run(6));
    expect(run(6, checkins(15, 28, 0))).toEqual(run(6));
  });

  it('홍조는 비교에서 뺀다', () => {
    expect(run(6, [skin(30, 'REDNESS')]).after).toEqual({ flares: 6, total: 28 });
  });

  describe('걸러 내는 경계', () => {
    it('평소 체크인 6번이면 fewCheckins, 7번이면 통과', () => {
      expect(compareBreak(b, goodAnswers(), [...checkins(1, 6, 3), ...checkins(29, 56, 6)]).kind).toBe('fewCheckins');
      expect(compareBreak(b, goodAnswers(), [...checkins(1, 7, 3), ...checkins(29, 56, 6)]).kind).not.toBe('fewCheckins');
    });

    it('쉬기 뒤 4주 체크인이 14번보다 적으면 fewCheckins', () => {
      expect(compareBreak(b, goodAnswers(), [...base, ...checkins(29, 41, 0)]).kind).toBe('fewCheckins');
      expect(compareBreak(b, goodAnswers(), [...base, ...checkins(29, 42, 0)]).kind).not.toBe('fewCheckins');
    });

    it('평소 먹은 날 2일이면 alreadyLow, 3일이면 통과(조금도 먹은 날)', () => {
      const breakDays = range(15, 56).map((n) => ans(n, 'none'));
      const low = [ans(2, 'ate'), ans(3, 'little'), ...range(4, 14).map((n) => ans(n, 'none')), ...breakDays];
      const ok = [ans(2, 'ate'), ans(3, 'little'), ans(4, 'little'), ...range(5, 14).map((n) => ans(n, 'none')), ...breakDays];
      expect(compareBreak(b, low, [...base, ...checkins(29, 56, 6)]).kind).toBe('alreadyLow');
      expect(compareBreak(b, ok, [...base, ...checkins(29, 56, 6)]).kind).toBe('fewer');
    });

    it('쉬기에 답 20일이면 notRested', () => {
      const days = [...range(2, 14).map((n) => ans(n, 'ate')), ...range(15, 34).map((n) => ans(n, 'none'))];
      expect(compareBreak(b, days, [...base, ...checkins(29, 56, 6)]).kind).toBe('notRested');
    });

    it('답 30일 중 none 20일이면 notRested, 21일이면 통과', () => {
      const baseline = range(2, 14).map((n) => ans(n, 'ate'));
      const mk = (none: number) => [...baseline, ...range(15, 44).map((n, i) => ans(n, i < none ? 'none' : 'little'))];
      const s = [...base, ...checkins(29, 56, 6)];
      expect(compareBreak(b, mk(20), s).kind).toBe('notRested');
      expect(compareBreak(b, mk(21), s).kind).toBe('fewer');
    });

    it('둘 이상 걸리면 fewCheckins가 먼저', () => {
      expect(compareBreak(b, [], checkins(1, 3, 1)).kind).toBe('fewCheckins');
      expect(compareBreak(b, [], [...base, ...checkins(29, 56, 6)]).kind).toBe('alreadyLow');
    });
  });

  it('같은 날의 답이나 체크인이 둘이면 나중 것 하나만 센다', () => {
    const days = [...goodAnswers(), ans(20, 'ate')];
    const s = [...base, ...checkins(29, 56, 6), skin(29, 'CLEAR')];
    expect(compareBreak(b, days, s).after).toEqual({ flares: 5, total: 28 });
  });
});
