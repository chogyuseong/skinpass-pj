// 음식 사진 모델의 답을 앱의 형식으로 바꾸는 것(2026-12-28 음식 사진). 잘못된 항목은 그 항목만 버리고 몇 개를 버렸는지 센다.
// 함께 볼 코드: src/shared/photo/reading.ts
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { MAX_ITEMS, parsePhotoReading, photoReadingSchema, rawPhotoSchema } from '../src/shared/photo/reading.ts';

const range = (min: number, max: number) => ({ min, max });
const nutrition = { kcal: range(300, 450), carbs: range(40, 60), protein: range(10, 15), fat: range(8, 14), sugar: range(3, 8) };
const item = (name: string, ingredients = [{ name: '밀가루', likelihood: 'certain' }], extra = {}) => ({ name, confidence: 'high', portion: '1그릇', nutrition, ingredients, ...extra });
const meal = (items: unknown[]) => ({ kind: 'meal', items, label: null });
const label = { isFoodLabel: true, productName: '바나나맛 우유', brand: null, rawIngredientsText: '원유, 설탕', ingredients: ['원유', '설탕'], allergyStatement: '우유 함유', crossContaminationText: '', nutrition: { servingSizeLabel: null, sugarGrams: 20, transFatGrams: 0, carbsGrams: 27, fiberGrams: null } };

describe('parsePhotoReading', () => {
  it('정상인 음식 두 개를 읽는다', () => {
    const r = parsePhotoReading(meal([item('크림 파스타'), item('샐러드')]));
    expect(r?.kind).toBe('meal');
    if (r?.kind !== 'meal') throw new Error();
    expect(r.items.map((i) => i.name)).toEqual(['크림 파스타', '샐러드']);
    expect(r.skipped).toBe(0);
    expect(r.items[0]!.nutrition.kcal).toEqual({ min: 300, max: 450 });
    expect(r.items[0]!.portion).toBe('1그릇');
    expect(photoReadingSchema.safeParse(r).success).toBe(true);
  });

  it('셋 중 하나의 재료가 비어 있으면 그 항목만 버리고 skipped에 센다', () => {
    const r = parsePhotoReading(meal([item('라떼', [{ name: '우유', likelihood: 'certain' }]), item('케이크', []), item('쿠키')]));
    if (r?.kind !== 'meal') throw new Error();
    expect(r.items.map((i) => i.name)).toEqual(['라떼', '쿠키']);
    expect(r.skipped).toBe(1);
  });

  // 유제품이 든 음식이 형식 오류로 말없이 빠지지 않도록, 어떤 식으로 잘못되었든 센다.
  it('유제품 재료가 든 항목이 형식 오류로 버려져도 skipped에 센다', () => {
    const bad = [
      item('', [{ name: '우유', likelihood: 'certain' }]),
      item('라떼'.repeat(31), [{ name: '우유', likelihood: 'certain' }]),
      item('치즈케이크', [{ name: '치즈', likelihood: 'certain' }, { name: '', likelihood: 'likely' }]),
      item('밀크티', [{ name: '우'.repeat(41), likelihood: 'certain' }]),
      item('피자', Array.from({ length: 31 }, (_, i) => ({ name: `치즈${i}`, likelihood: 'certain' }))),
      { name: '크림빵', confidence: 'high' },
      '우유',
      null,
    ];
    const r = parsePhotoReading(meal([item('밥'), ...bad]));
    if (r?.kind !== 'meal') throw new Error();
    expect(r.items.map((i) => i.name)).toEqual(['밥']);
    expect(r.skipped).toBe(bad.length);
  });

  it(`${MAX_ITEMS}개를 넘는 항목은 skipped에 센다`, () => {
    const r = parsePhotoReading(meal(Array.from({ length: 9 }, (_, i) => item(`음식${i}`))));
    if (r?.kind !== 'meal') throw new Error();
    expect(r.items).toHaveLength(8);
    expect(r.skipped).toBe(1);
  });

  it('범위가 잘못되면 항목은 살리고 그 값만 null', () => {
    const r = parsePhotoReading(meal([item('밥', undefined, { nutrition: { ...nutrition, kcal: range(500, 300), carbs: range(-1, 5), protein: { min: 1, max: Infinity }, fat: range(0, 501), sugar: 'x' } }), item('국', undefined, { nutrition: { kcal: range(0, 5001) } })]));
    if (r?.kind !== 'meal') throw new Error();
    expect(r.items[0]!.nutrition).toEqual({ kcal: null, carbs: null, protein: null, fat: null, sugar: null });
    expect(r.items[1]!.nutrition).toEqual({ kcal: null, carbs: null, protein: null, fat: null, sugar: null });
    const ok = parsePhotoReading(meal([item('밥', undefined, { nutrition: { ...nutrition, kcal: range(0, 5000), fat: range(500, 500) } })]));
    if (ok?.kind !== 'meal') throw new Error();
    expect(ok.items[0]!.nutrition.kcal).toEqual({ min: 0, max: 5000 });
    expect(ok.items[0]!.nutrition.fat).toEqual({ min: 500, max: 500 });
  });

  it('모르는 확신은 low, 모르는 likelihood는 possible로 본다', () => {
    const r = parsePhotoReading(meal([item('라떼', [{ name: '우유', likelihood: 'maybe' }], { confidence: 'sure' })]));
    if (r?.kind !== 'meal') throw new Error();
    expect(r.items[0]!.confidence).toBe('low');
    expect(r.items[0]!.ingredients).toEqual([{ name: '우유', likelihood: 'possible' }]);
  });

  it('남은 항목이 없으면 none/unclear', () => {
    expect(parsePhotoReading(meal([]))).toEqual({ kind: 'none', reason: 'unclear' });
    expect(parsePhotoReading(meal([item('', [])]))).toEqual({ kind: 'none', reason: 'unclear' });
  });

  it('포장지를 읽으면 label, isFoodLabel이 false거나 형식이 틀리면 none/unclear', () => {
    const r = parsePhotoReading({ kind: 'label', items: [], label });
    expect(r?.kind).toBe('label');
    if (r?.kind !== 'label') throw new Error();
    expect(r.label.productName).toBe('바나나맛 우유');
    expect(r.label.brand).toBeUndefined();
    expect(r.label.nutrition.servingSizeLabel).toBeUndefined();
    expect(photoReadingSchema.safeParse(r).success).toBe(true);
    expect(parsePhotoReading({ kind: 'label', items: [], label: { ...label, isFoodLabel: false } })).toEqual({ kind: 'none', reason: 'unclear' });
    expect(parsePhotoReading({ kind: 'label', items: [], label: { ...label, ingredients: 'x' } })).toEqual({ kind: 'none', reason: 'unclear' });
    expect(parsePhotoReading({ kind: 'label', items: [], label: null })).toEqual({ kind: 'none', reason: 'unclear' });
  });

  it('음식이 아니면 none/not_food, 흐리면 none/unclear', () => {
    expect(parsePhotoReading({ kind: 'not_food', items: [], label: null })).toEqual({ kind: 'none', reason: 'not_food' });
    expect(parsePhotoReading({ kind: 'unclear', items: [], label: null })).toEqual({ kind: 'none', reason: 'unclear' });
  });

  it('객체가 아니거나 kind를 모르면 null', () => {
    for (const raw of ['meal', null, undefined, 3, [meal([item('밥')])], {}, { kind: 'dessert', items: [] }]) expect(parsePhotoReading(raw)).toBeNull();
  });
});

describe('rawPhotoSchema', () => {
  // 갈래(union)를 받지 못하는 모델이 있어 맨 위는 한 겹짜리 객체다.
  it('JSON Schema의 맨 위가 object이고 anyOf/oneOf가 없다', () => {
    const schema = z.toJSONSchema(rawPhotoSchema) as Record<string, unknown>;
    expect(schema.type).toBe('object');
    expect(schema.anyOf).toBeUndefined();
    expect(schema.oneOf).toBeUndefined();
    expect(Object.keys(schema.properties as object).sort()).toEqual(['items', 'kind', 'label']);
  });
});

describe('photoReadingSchema', () => {
  it('앱은 서버의 답을 다시 검증한다', () => {
    expect(photoReadingSchema.safeParse({ kind: 'none', reason: 'not_food' }).success).toBe(true);
    expect(photoReadingSchema.safeParse({ kind: 'meal', items: [], skipped: 0 }).success).toBe(false);
    expect(photoReadingSchema.safeParse({ kind: 'none', reason: 'other' }).success).toBe(false);
  });
});
