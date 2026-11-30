/**
 * 피부 로그의 14일 예시. 저장하지 않으며, 예시라는 표시와 함께만 보여준다.
 */

import type { ConsumptionLog, SkinCheckin, SkinStatus } from '../../shared/types/domain.ts';

const DAY = 86_400_000;
// 유제품을 많이 먹은 이틀 뒤에 트러블이 나타나는 14일치 예시
const DAIRY = [29, 29, 0, 0, 29, 29, 0, 0, 10, 29, 29, 0, 0, 0];
const SUGAR = [20, 10, 20, 10, 10, 20, 10, 20, 10, 20, 10, 10, 20, 10];
const CARB = [14, 20, 14, 14, 20, 14, 20, 14, 14, 14, 20, 14, 14, 20];
const STATUS: SkinStatus[] = ['CLEAR', 'CLEAR', 'INFLAMED_ACNE', 'OILY_CONGESTED', 'CLEAR', 'CLEAR', 'INFLAMED_ACNE', 'OILY_CONGESTED', 'CLEAR', 'CLEAR', 'CLEAR', 'INFLAMED_ACNE', 'OILY_CONGESTED', 'CLEAR'];

export function buildPreview(now = new Date()): { logs: ConsumptionLog[]; checkins: SkinCheckin[] } {
  const at = (index: number, hour: number) => {
    const d = new Date(now.getTime() - (13 - index) * DAY);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString();
  };
  return {
    logs: DAIRY.map((dairy, i) => {
      const axes = { dairy, sugar: SUGAR[i]!, carb: CARB[i]!, fat: 10 };
      return { id: `preview-l${i}`, name: '예시 식단', consumedAt: at(i, 13), axes, totalScore: axes.dairy + axes.sugar + axes.carb + axes.fat };
    }),
    checkins: STATUS.map((status, i) => ({ id: `preview-c${i}`, checkedAt: at(i, 8), status })),
  };
}
