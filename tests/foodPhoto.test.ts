// 메뉴·상품에 붙는 음식 사진. 엉뚱한 음식의 사진이 붙지 않는지, 파일과 출처 기록이 규칙과 맞는지 본다.
// 함께 볼 코드: src/client/lib/foodPhoto.ts, src/client/components/ui/FoodIcon.tsx, docs/사진출처.md
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FOOD_PHOTO_KEYS, foodPhoto } from '../src/client/lib/foodPhoto.ts';
import { FRANCHISE_MENUS } from '../src/shared/data/seedData.ts';

const dir = new URL('../src/client/assets/food/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.webp')).map((f) => f.replace('.webp', '')).sort();
const doc = readFileSync(new URL('../docs/사진출처.md', import.meta.url), 'utf8');

// 저작권 없는 알맞은 사진을 찾지 못한 메뉴. 사진을 더하면 여기서 뺀다.
const EXPECTED = ['고구마라떼', '곡물라떼', '곱창구이', '딸기라떼', '비빔냉면', '소금빵', '순대', '순두부찌개', '알리오 올리오', '잔치국수', '쫄면', '찜닭', '카페 모카', '카페모카', '칼국수', '호떡', '화이트 초콜릿 모카'];

describe('음식 사진 고르기', () => {
  it.each([
    ['맥도날드', '빅맥', 'burger', 'cheeseburger'], ['맥도날드', '맥스파이시 상하이 버거', 'burger', 'chicken-burger'], ['버거킹', '와퍼', 'burger', 'burger'],
    ['맥도날드', '후렌치 후라이', 'burger', 'fries'], ['도미노피자', '포테이토', 'pizza', 'pizza'], ['도미노피자', '웨스턴 핫 윙', 'pizza', 'fried-chicken'],
    ['써브웨이', '스테이크 & 치즈', 'burger', 'sandwich'], ['배스킨라빈스', '뉴욕 치즈케이크', 'bakery', 'icecream'], ['BBQ', '황금올리브치킨', 'chicken', 'fried-chicken'],
    ['일반 음식', '마라탕', 'meal', 'malatang'], ['일반 음식', '물냉면', 'meal', 'naengmyeon'],
  ])('%s %s → %s의 사진 %s', (brand, name, category, key) => expect(foodPhoto({ brand, name, category })).toBe(key));

  it.each([['크림 파스타 소스', 'sauce'], ['눈물나는 쌀떡볶이 스낵 160g', 'snack'], ['불고기 양념', 'sauce'], ['고등어 통조림', 'processed'], ['스팸 200g', 'processed']])(
    '%s은 이름에 음식 낱말이 있어도 그 음식 사진을 쓰지 않는다', (name, category) => expect(foodPhoto({ name, category })).toBeNull());

  it('사진을 못 찾은 메뉴에는 비슷한 이름의 다른 음식 사진을 붙이지 않는다(그림이 나온다)', () => {
    const without = FRANCHISE_MENUS.filter((m) => !foodPhoto({ name: m.menuName, category: m.category, brand: m.brandName })).map((m) => m.menuName);
    expect([...new Set(without)].sort()).toEqual(EXPECTED);
  });
});

describe('사진 파일과 출처', () => {
  it('규칙에 나오는 사진이 모두 있고, 쓰지 않는 파일이 없다', () => expect(files).toEqual([...FOOD_PHOTO_KEYS].sort()));
  it('사진마다 출처가 있고, 저작권 없는 것(CC0·퍼블릭 도메인)뿐이다', () => {
    const rows = [...doc.matchAll(/^\| ([a-z-]+) \| \[.+\]\((https:\/\/(?:commons\.wikimedia\.org|www\.flickr\.com|wordpress\.org)\/\S+)\) \| .+ \| (.+) \|$/gm)];
    expect(rows.map((r) => r[1]).sort()).toEqual(files);
    for (const r of rows) expect([r[1], /^(CC0|Public domain)/.test(r[3]!)]).toEqual([r[1], true]);
  });
  it('한 장은 20KB, 모두 합쳐 1MB를 넘지 않는다', () => {
    const sizes = files.map((f) => statSync(new URL(`${f}.webp`, dir)).size);
    expect(Math.max(...sizes)).toBeLessThan(20_000);
    expect(sizes.reduce((a, b) => a + b, 0)).toBeLessThan(1_000_000);
  });
});
