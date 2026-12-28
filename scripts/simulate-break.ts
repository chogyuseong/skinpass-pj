/**
 * 유제품 쉬기 8주의 전후 비교(compareBreak)가 가상 기록에서 "쉬는 동안 트러블이 적었습니다"를 얼마나 내는지 잰다.
 * 사용법: node scripts/simulate-break.ts
 *
 * 왜 재는가: 한 사람의 전후 비교로는 원인을 가릴 수 없다. 유제품과 피부가 무관해도 "적었다"가 나오는 비율을 숫자로 남겨,
 * 화면이 결과 옆에 "우연이나 다른 이유일 수 있다"를 접지 않고 두는 근거로 쓴다(docs/superpowers/specs/2026-12-28-dairy-break-design.md).
 *
 * 모형(어림이다)
 * - 하루 트러블 여부는 마르코프 사슬이다. 오늘 트러블일 확률 = 이어짐 x 어제 트러블(0 또는 1) + (1 - 이어짐) x 그날의 평균 확률.
 *   이어짐 0.6은 트러블이 며칠씩 이어지는 것을 흉내 낸다.
 * - 평균 확률은 경우마다 다르다. 변하는 경우는 쉬기 시작(15일째) 뒤 10일에 걸쳐 같은 폭으로 목표값까지 간다.
 * - 유제품 답은 평소 2주에 90% "먹음", 쉬기 6주에 90% "안 먹음"(나머지는 "조금")이라 걸러 내기에 거의 걸리지 않는다.
 *   첫날은 묻지 않으므로 답이 없다.
 * - 답과 체크인은 각각 15%의 날이 빠진다.
 * - 시드를 고정해 같은 결과를 낸다.
 * 확인할 테스트: 없음(숫자는 설계 문서와 docs/scoring-rationale.md에 옮긴다)
 */

import { PROGRAM_DAYS, compareBreak, type DairyDay, type DayStatus } from '../src/shared/engine/dairyBreak.ts';

const RUNS = 6000;
const MISSING = 0.15;
const START = '2026-12-28';

/** mulberry32: 시드가 같으면 같은 수열 */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const dateOf = (n: number) => new Date(Date.UTC(2026, 11, 28 + n - 1)).toISOString().slice(0, 10);

/** start에서 target으로, from일째부터 10일에 걸쳐 같은 폭으로 간다. */
const ramp = (start: number, target: number, from: number) => (n: number) =>
  start + (target - start) * Math.min(1, Math.max(0, (n - from) / 10));

interface Case { name: string; mean: (n: number) => number; carry: number }

const cases: Case[] = [
  { name: '무관 40%', mean: () => 0.4, carry: 0.6 },
  { name: '무관하고 나쁠 때 시작(75% → 40%, 1일째부터 10일)', mean: ramp(0.75, 0.4, 1), carry: 0.6 },
  { name: '효과 큼 50% → 15%', mean: ramp(0.5, 0.15, 14), carry: 0.6 },
  { name: '효과 중간 45% → 25%', mean: ramp(0.45, 0.25, 14), carry: 0.6 },
  { name: '무관하고 이어짐 없음 40%', mean: () => 0.4, carry: 0 },
];

function simulate(c: Case, seed: number) {
  const r = rng(seed);
  const counts: Record<string, number> = {};
  for (let run = 0; run < RUNS; run++) {
    const days: DairyDay[] = [];
    const skin: DayStatus[] = [];
    let yesterday = r() < c.mean(1) ? 1 : 0;
    for (let n = 1; n <= PROGRAM_DAYS; n++) {
      const flare = r() < c.carry * yesterday + (1 - c.carry) * c.mean(n) ? 1 : 0;
      yesterday = flare;
      if (r() >= MISSING) skin.push({ day: dateOf(n), status: flare ? 'INFLAMED_ACNE' : 'CLEAR' });
      if (n > 1 && r() >= MISSING) {
        const usual = r() < 0.9;
        const answer = n <= 14 ? (usual ? 'ate' : 'little') : (usual ? 'none' : 'little');
        days.push({ day: dateOf(n), answer });
      }
    }
    const { kind } = compareBreak({ startedOn: START }, days, skin);
    counts[kind] = (counts[kind] ?? 0) + 1;
  }
  return counts;
}

const pct = (v = 0) => `${Math.round((v / RUNS) * 100)}%`;
console.log(`각 ${RUNS}회, 답과 체크인 ${MISSING * 100}% 빠짐`);
cases.forEach((c, i) => {
  const counts = simulate(c, 20261228 + i);
  const rest = Object.entries(counts).filter(([k]) => k !== 'fewer').map(([k, v]) => `${k} ${pct(v)}`).join(', ');
  console.log(`${c.name}: fewer ${pct(counts.fewer)} (${rest})`);
});
