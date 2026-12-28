/**
 * 유제품 쉬기 8주의 날짜 계산과 전후 비교. 화면은 이 결과를 그리기만 한다.
 *
 * - 기간: 평소대로 먹는 2주(1~14일째) → 쉬는 6주(15~56일째). 57일째부터는 끝난 것으로 본다.
 * - 날짜는 'YYYY-MM-DD' 문자열만 받고, 차이는 Date.UTC로 센다. 기기 시간대나 서머타임에 따라 하루가 23·25시간이 되어도 날 수는 같다.
 * - 기기 시계가 시작일보다 뒤로 가도 화면에는 1일째로 보인다(breakProgress). 0일째나 음수를 보이지 않기 위해서다.
 * - 답하지 않은 날은 쉰 날로도 먹은 날로도 세지 않는다. 하루 먹었다고 처음부터 다시 하지 않는다.
 * - 비교는 평소(1~14일)와 쉬기의 뒤 4주(29~56일)만 본다. 쉬기 첫 2주는 변화가 자리 잡는 기간으로 보고 뺀다.
 *   홍조는 원인이 다양해 72시간 분석(correlationEngine.ts)과 같이 비교에서 뺀다.
 * - 이 비교로는 원인을 가릴 수 없다. 유제품과 피부가 무관한 가상 기록에서도 "적었다"가 꽤 나온다(scripts/simulate-break.ts).
 *   그래서 결과는 횟수로만 돌려주고, 문구는 화면이 "우연이나 다른 이유일 수 있다"와 함께 적는다.
 * - 아래 숫자 기준에는 문헌 근거가 없는 어림값이다. 바꾸면 simulate-break.ts를 다시 돌려 설계 문서의 숫자도 고친다.
 * 확인할 테스트: tests/dairyBreak.test.ts
 */

import type { SkinStatus } from '../types/domain.ts';
import { FLARE } from './correlationEngine.ts';

export const BASELINE_DAYS = 14;
export const PROGRAM_DAYS = 56;
// 쉬기 중 비교에 쓰는 첫날(쉬기 3주째의 첫날)
export const COMPARE_FROM_DAY = 29;
// 이만큼 체크인이 없으면 비교하지 않는다(평소, 쉬기의 뒤 4주).
const MIN_BEFORE_CHECKINS = 7;
const MIN_AFTER_CHECKINS = 14;
// 평소 2주에 먹은 날(조금 포함)이 이보다 적으면 쉬기 전에도 거의 먹지 않은 것이다.
const MIN_BASELINE_ATE = 3;
// 쉬기 6주에 답한 날이 이보다 적거나, 그중 "안 먹음"의 비율이 이보다 낮으면 쉬었다고 보지 않는다.
const MIN_BREAK_ANSWERS = 21;
const MIN_RESTED_PERCENT = 70;
// 트러블 비율 차이가 이만큼(20%p) 이상이어야 "적었다/많았다"로 본다.
const MIN_DIFF_PERCENT = 20;

export type DairyAnswer = 'none' | 'little' | 'ate';
/** day: 먹은 날(YYYY-MM-DD). 답한 날이 아니다 */
export interface DairyDay { day: string; answer: DairyAnswer }
export interface DairyBreak { startedOn: string }
export interface DayStatus { day: string; status: SkinStatus }
export interface Tally { flares: number; total: number }

export type BreakPhase = 'baseline' | 'break' | 'done';
export type CompareKind = 'fewCheckins' | 'alreadyLow' | 'notRested' | 'fewer' | 'similar' | 'more';

const utc = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y!, m! - 1, d!);
};

/** 시작한 날이 1. 앞선 날은 0 이하 */
export function dayNumber(b: DairyBreak, day: string): number {
  return Math.round((utc(day) - utc(b.startedOn)) / 86_400_000) + 1;
}

/** day에서 n일 뒤(음수면 앞)의 날짜 */
export function addDays(day: string, n: number): string {
  return new Date(utc(day) + n * 86_400_000).toISOString().slice(0, 10);
}

/**
 * 홈이 오늘 묻는 유제품 질문의 날(어제). 어제가 쉬기의 1~56일째가 아니면 null이다.
 * 첫날에는 어제가 시작 전이라 묻지 않고, 57일째에는 56일째를 묻는다.
 */
export function dairyQuestionDay(b: DairyBreak, today: string): string | null {
  const yesterday = addDays(today, -1);
  const n = dayNumber(b, yesterday);
  return n >= 1 && n <= PROGRAM_DAYS ? yesterday : null;
}

/** 쉬기의 1~56일째에 답한 날 수. 홈의 물방울이 "56일 중 기록한 날"로 쓴다. */
export function answeredDays(b: DairyBreak, days: readonly DairyDay[]): number {
  return answers(b, days, 1, PROGRAM_DAYS).answered;
}

export function breakProgress(b: DairyBreak, today: string): { dayNumber: number; week: number; phase: BreakPhase } {
  const n = Math.max(1, dayNumber(b, today));
  const phase: BreakPhase = n <= BASELINE_DAYS ? 'baseline' : n <= PROGRAM_DAYS ? 'break' : 'done';
  return { dayNumber: n, week: Math.min(PROGRAM_DAYS / 7, Math.ceil(n / 7)), phase };
}

/** 같은 날이 여러 번 있으면 나중 것만 남기고, 며칠째인지와 함께 돌려준다. */
function byDay<T extends { day: string }>(b: DairyBreak, items: readonly T[]): { n: number; item: T }[] {
  const map = new Map<string, T>();
  for (const item of items) map.set(item.day, item);
  return [...map.values()].map((item) => ({ n: dayNumber(b, item.day), item }));
}

function tally(b: DairyBreak, skin: readonly DayStatus[], from: number, to: number): Tally {
  let flares = 0;
  let total = 0;
  for (const { n, item } of byDay(b, skin)) {
    if (n < from || n > to || item.status === 'REDNESS') continue;
    total++;
    if (FLARE.includes(item.status)) flares++;
  }
  return { flares, total };
}

function answers(b: DairyBreak, days: readonly DairyDay[], from: number, to: number) {
  const inRange = byDay(b, days).filter(({ n }) => n >= from && n <= to).map(({ item }) => item.answer);
  const rested = inRange.filter((a) => a === 'none').length;
  return { answered: inRange.length, rested, ate: inRange.length - rested };
}

export function weekSummary(b: DairyBreak, days: readonly DairyDay[], skin: readonly DayStatus[], week: number) {
  const from = (week - 1) * 7 + 1;
  const to = week * 7;
  const { flares, total } = tally(b, skin, from, to);
  return { week, ...answers(b, days, from, to), flares, checkins: total };
}

export function compareBreak(b: DairyBreak, days: readonly DairyDay[], skin: readonly DayStatus[]): { kind: CompareKind; before: Tally; after: Tally } {
  const before = tally(b, skin, 1, BASELINE_DAYS);
  const after = tally(b, skin, COMPARE_FROM_DAY, PROGRAM_DAYS);
  const result = (kind: CompareKind) => ({ kind, before, after });

  if (before.total < MIN_BEFORE_CHECKINS || after.total < MIN_AFTER_CHECKINS) return result('fewCheckins');
  if (answers(b, days, 1, BASELINE_DAYS).ate < MIN_BASELINE_ATE) return result('alreadyLow');
  const rest = answers(b, days, BASELINE_DAYS + 1, PROGRAM_DAYS);
  // 비율은 정수 곱셈으로 비교한다. 나눗셈의 끝자리 오차로 경계(70%, 20%p)에서 결과가 바뀌지 않게 하기 위해서다.
  if (rest.answered < MIN_BREAK_ANSWERS || rest.rested * 100 < rest.answered * MIN_RESTED_PERCENT) return result('notRested');

  // (before 비율 - after 비율) * before.total * after.total
  const diff = before.flares * after.total - after.flares * before.total;
  const bar = MIN_DIFF_PERCENT * before.total * after.total;
  if (diff * 100 >= bar) return result('fewer');
  if (-diff * 100 >= bar) return result('more');
  return result('similar');
}
