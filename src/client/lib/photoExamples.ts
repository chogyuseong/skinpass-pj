/**
 * 음식 사진 결과의 예시 셋(2026-12-28 음식 사진). 사진 읽기가 준비되기 전에도 결과가 어떻게 보이는지 보여 주려고 둔다.
 * 보여 주려고 만든 값이며 출처가 없다. 실제 음식의 영양 정보로 쓰지 않는다.
 * 이 값은 PhotoResultSheet에 example=true로만 들어간다. 그때는 기록 버튼을 그리지 않는다(실제 사진에 예시 값이 붙는 길이 없다).
 * 셋의 유제품 판정은 차례로 seen(카페라떼의 우유), not_seen, maybe(샐러드의 치즈가 possible)다. tests/photoFlow.test.tsx가 확인한다.
 */

import type { MealItem, PhotoReading } from '../../shared/photo/reading.ts';

const nutrition = (kcal: [number, number], carbs: [number, number], protein: [number, number], fat: [number, number], sugar: [number, number]): MealItem['nutrition'] => ({
  kcal: { min: kcal[0], max: kcal[1] }, carbs: { min: carbs[0], max: carbs[1] }, protein: { min: protein[0], max: protein[1] },
  fat: { min: fat[0], max: fat[1] }, sugar: { min: sugar[0], max: sugar[1] },
});

export interface PhotoExample { id: string; title: string; reading: Extract<PhotoReading, { kind: 'meal' }> }

export const PHOTO_EXAMPLES: readonly PhotoExample[] = [
  {
    id: 'latte', title: '카페라떼와 크루아상',
    reading: { kind: 'meal', skipped: 0, items: [
      { name: '카페라떼', confidence: 'high', portion: '1잔', nutrition: nutrition([150, 220], [12, 18], [7, 11], [6, 11], [10, 16]),
        ingredients: [{ name: '우유', likelihood: 'certain' }, { name: '에스프레소', likelihood: 'certain' }] },
      { name: '크루아상', confidence: 'medium', portion: '1개', nutrition: nutrition([230, 300], [25, 32], [4, 6], [12, 17], [4, 7]),
        ingredients: [{ name: '밀가루', likelihood: 'certain' }, { name: '버터', likelihood: 'likely' }, { name: '설탕', likelihood: 'likely' }] },
    ] },
  },
  {
    id: 'stew', title: '김치찌개와 공기밥',
    reading: { kind: 'meal', skipped: 0, items: [
      { name: '김치찌개', confidence: 'high', portion: '1그릇', nutrition: nutrition([250, 380], [10, 18], [15, 24], [14, 24], [3, 6]),
        ingredients: [{ name: '김치', likelihood: 'certain' }, { name: '돼지고기', likelihood: 'certain' }, { name: '두부', likelihood: 'certain' }, { name: '고춧가루', likelihood: 'likely' }] },
      { name: '공기밥', confidence: 'high', portion: '1공기', nutrition: nutrition([280, 320], [62, 70], [5, 6], [0, 1], [0, 0]),
        ingredients: [{ name: '쌀밥', likelihood: 'certain' }] },
    ] },
  },
  {
    id: 'salad', title: '치킨텐더 샐러드',
    reading: { kind: 'meal', skipped: 0, items: [
      { name: '치킨텐더 샐러드', confidence: 'medium', portion: '1접시', nutrition: nutrition([380, 560], [20, 34], [22, 32], [20, 34], [5, 10]),
        ingredients: [{ name: '양상추', likelihood: 'certain' }, { name: '닭고기 튀김', likelihood: 'certain' }, { name: '드레싱', likelihood: 'likely' }, { name: '치즈', likelihood: 'possible' }] },
    ] },
  },
];
