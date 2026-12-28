/**
 * 먹은 양. 한 봉지를 반만 먹어도 전체 점수가 들어가던 문제를 고친다(고객 불편 분석 8번).
 *
 * 고를 수 있는 양은 PORTIONS뿐이다. 늘리면 store의 logSchema 상한(MAX_PORTION배)도 함께 고친다.
 * 쓰는 곳: result/ResultDrawer.tsx, dining/DiningExplorer.tsx, log/SkinLogView.tsx, store의 updateLog. 확인할 테스트: tests/portion.test.tsx
 */

import type { AxisScores } from '../../shared/types/domain.ts';

export const PORTIONS = [[0.5, '절반'], [1, '1개'], [1.5, '1.5개'], [2, '2개']] as const;
export type Portion = (typeof PORTIONS)[number][0];
export const MAX_PORTION = 2;

/** 점수와 축을 양만큼 곱해 반올림한다. 축의 합과 총점은 반올림 때문에 1점쯤 어긋날 수 있다. */
export function scalePortion({ axes, totalScore }: { axes: AxisScores; totalScore: number }, portion: number): { axes: AxisScores; totalScore: number } {
  const r = (n: number) => Math.round(n * portion);
  return { axes: { dairy: r(axes.dairy), sugar: r(axes.sugar), carb: r(axes.carb), fat: r(axes.fat) }, totalScore: r(totalScore) };
}

/**
 * 음식 사진의 양 이름. 사진에서 본 양("1접시")에 대한 배수라 "1개" 대신 "전부", "1.5배"로 적는다(2026-12-28 검토).
 * 사진으로 남긴 기록은 이름이 PHOTO_LOG_SUFFIX로 끝난다(components/photo/PhotoResultSheet.tsx). 기록 목록도 이것으로 같은 이름을 쓴다.
 */
export const PHOTO_PORTION_LABELS: Record<Portion, string> = { 0.5: '절반', 1: '전부', 1.5: '1.5배', 2: '2배' };
export const PHOTO_LOG_SUFFIX = ' (사진)';

export const portionLabel = (portion: number, photo = false) =>
  (photo ? PHOTO_PORTION_LABELS[portion as Portion] : undefined) ?? PORTIONS.find(([p]) => p === portion)?.[1] ?? `${portion}개`;
