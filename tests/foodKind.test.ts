// 메뉴·상품의 종류별 그림(2026-12-25 살아 움직이는 화면). 이름의 낱말을 먼저 보고, 없으면 분류로 정한다.
// 그림은 우유 여부를 말하지 않는다: 아메리카노와 라떼는 같은 그림이다.
// 함께 볼 코드: src/client/lib/foodKind.ts, src/client/components/ui/FoodIcon.tsx
import { describe, expect, it } from 'vitest';
import { FOOD_KINDS, foodKind } from '../src/client/lib/foodKind.ts';
import { FRANCHISE_MENUS, PRODUCTS } from '../src/shared/data/seedData.ts';

describe('종류 정하기', () => {
  it.each([
    [{ name: '카페 아메리카노', category: 'cafe' }, 'coffee'],
    [{ name: '카페라떼', category: 'cafe' }, 'coffee'],
    [{ name: '유자 민트 티', category: 'cafe' }, 'tea'],
    [{ name: '뿌링클', category: 'chicken' }, 'chicken'],
    [{ name: '로제떡볶이', category: 'bunsik' }, 'rice-cake'],
    [{ name: '참치김밥', category: 'bunsik' }, 'gimbap'],
    [{ name: '글레이즈드', category: 'bakery' }, 'donut'],
    [{ name: '뉴욕 치즈케이크', category: 'bakery' }, 'cake'],
    [{ name: '소금빵', category: 'bakery' }, 'bread'],
    [{ name: 'xyz', category: 'xyz' }, 'etc'],
  ])('%o → %s', (item, kind) => expect(foodKind(item)).toBe(kind));

  it('커피와 라떼는 같은 그림이다(그림이 우유 여부를 말하지 않는다)', () => {
    expect(foodKind({ name: '아메리카노', category: 'cafe' })).toBe(foodKind({ name: '카페 라떼', category: 'cafe' }));
    expect(foodKind({ name: '아메리카노 블랙', category: 'coffee' })).toBe(foodKind({ name: '컵 카페라떼', category: 'coffee' }));
  });

  it('이름에 낱말이 없으면 브랜드와 분류로 정한다', () => {
    expect(foodKind({ name: '엄마는 외계인', category: 'bakery', brand: '배스킨라빈스' })).toBe('icecream');
    expect(foodKind({ name: '갈비천왕', category: 'chicken' })).toBe('chicken');
    expect(foodKind({ name: '볶음면', category: 'ramen' })).toBe('noodle');
  });

  it('비슷한 글자에 속지 않는다', () => {
    expect(foodKind({ name: '떡갈비(냉동)', category: 'meat' })).not.toBe('rice-cake');
    expect(foodKind({ name: '까르보불닭볶음면', category: 'ramen' })).toBe('noodle');
    expect(foodKind({ name: '초코에몽', category: 'dairy' })).toBe('drink');
  });
});

describe('내장 데이터', () => {
  it('내장 메뉴는 모두 기본 그림이 아닌 종류를 가진다', () => {
    expect(FRANCHISE_MENUS.length).toBeGreaterThanOrEqual(118);
    const etc = FRANCHISE_MENUS.filter((m) => foodKind({ name: m.menuName, category: m.category, brand: m.brandName }) === 'etc');
    expect(etc.map((m) => `${m.brandName} ${m.menuName}`)).toEqual([]);
  });

  it('내장 상품의 분류는 모두 종류에 이어진다(기본 그림을 쓰는 분류는 여기 적은 것뿐이다)', () => {
    // 소스·양념과 과일은 맞는 그림이 없어 기본 그림을 쓴다.
    const ETC_CATEGORIES = ['sauce', 'fruit'];
    for (const category of new Set(PRODUCTS.map((p) => p.category))) {
      const kind = foodKind({ name: '', category });
      expect([category, ETC_CATEGORIES.includes(category) ? 'etc' : kind !== 'etc']).toEqual([category, ETC_CATEGORIES.includes(category) ? kind : true]);
    }
  });

  it('종류는 정해진 목록 안에 있다', () => {
    for (const p of PRODUCTS) expect(FOOD_KINDS).toContain(foodKind(p));
  });
});
