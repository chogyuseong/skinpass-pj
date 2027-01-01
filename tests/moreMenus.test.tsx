// 2026-12-31에 더한 메뉴(공식 알레르기 표, 일반 음식)와 새 분류.
// 함께 볼 코드: src/shared/data/officialMenus.ts, generalMenus.ts, src/client/lib/menu.ts, db/migrations/2026-12-31-menu-categories.sql
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { menuLogName } from '../src/client/lib/logFood.ts';
import { needsDairyCheck } from '../src/client/lib/menu.ts';
import { FRANCHISE_MENUS } from '../src/shared/data/seedData.ts';
import { GENERAL_BRAND, isMilkAbsent } from '../src/shared/data/seedHelpers.ts';
import { isDairyTrap } from '../src/shared/engine/search.ts';
import { DEFAULT_PROFILE, FRANCHISE_CATEGORIES } from '../src/shared/types/domain.ts';
import { buildSeedSql } from '../scripts/seedSql.ts';

const menu = (brand: string, name: string) => FRANCHISE_MENUS.find((m) => m.brandName === brand && m.menuName === name)!;
const strict = { ...DEFAULT_PROFILE, strictDairyFree: true };

describe('공식 알레르기 표를 옮긴 메뉴', () => {
  // 홈페이지의 표에서 옮긴 값(docs/메뉴출처.md). 표가 바뀌면 확인 날짜와 함께 고친다.
  it.each([
    ['맥도날드', '빅맥', true], ['맥도날드', '맥치킨 모짜렐라', true], ['맥도날드', '더블 불고기버거', true],
    ['맥도날드', '햄버거', false], ['맥도날드', '맥치킨', false], ['맥도날드', '불고기버거', false],
    ['버거킹', '치즈와퍼', true], ['버거킹', '치킨버거', true], ['버거킹', '와퍼', false], ['버거킹', '불고기와퍼', false],
    ['도미노피자', '페퍼로니', true], ['도미노피자', '웨스턴 핫 윙', false], ['써브웨이', '스파이시 쉬림프', true],
  ])('%s %s: 우유 표시 %s', (brand, name, milk) => {
    const m = menu(brand, name);
    expect([m.dairyStatus === 'contains', isMilkAbsent(m)]).toEqual([milk, !milk]);
    expect(m.officialSourceNote).toContain('2026-12-31 확인');
  });
  // 숨은 함정은 유제품이 든 것으로 알려진 메뉴에만 붙는다(2027-01-01, QA-26). "포함 가능성"은 함정이 아니라 확인되지 않음이다.
  it('써브웨이의 "포함 가능성"은 없다고도 있다고도 하지 않는다', () => {
    const m = menu('써브웨이', '에그마요');
    expect([m.dairyStatus, isMilkAbsent(m), isDairyTrap(m), needsDairyCheck(m, strict)]).toEqual(['unverified', false, false, true]);
  });
  it('우유 표시가 없는 메뉴도 "유제품 없음"이라고 하지 않고, 차단 모드에서는 확인되지 않음이다', () => {
    for (const m of FRANCHISE_MENUS.filter(isMilkAbsent)) {
      expect([m.id, m.dairyStatus, isDairyTrap(m), needsDairyCheck(m, strict), needsDairyCheck(m, DEFAULT_PROFILE)]).toEqual([m.id, 'unverified', false, true, false]);
      expect(m.officialSourceNote).toMatch(/같은 주방에서 섞일 수 있으니.*매장에 확인/);
    }
  });
});

describe('일반 음식', () => {
  it('우유가 없다고 표시한 것이 없고, 식당마다 다르다고 알린다', () => {
    const general = FRANCHISE_MENUS.filter((m) => m.brandName === GENERAL_BRAND);
    expect(general.length).toBeGreaterThan(80);
    for (const m of general) expect([m.id, m.dairyStatus !== 'none', m.officialSourceNote.includes('식당마다 재료가 다르니')]).toEqual([m.id, true, true]);
  });
  it('기록 이름에는 "일반 음식"을 붙이지 않는다', () =>
    expect([menuLogName(menu(GENERAL_BRAND, '비빔밥')), menuLogName(menu('버거킹', '와퍼'))]).toEqual(['비빔밥', '버거킹 와퍼']));
});

describe('새 분류의 D1 마이그레이션', () => {
  const read = (path: string) => readFileSync(new URL(`../db/${path}`, import.meta.url), 'utf8');
  const migration = read('migrations/2026-12-31-menu-categories.sql');
  const old = read('schema.sql').replace(", 'burger', 'pizza', 'meal'", '');
  const count = (db: DatabaseSync) => db.prepare('SELECT count(*) n FROM franchise_menus').get()?.n;
  it('분류 목록이 타입, 새 표, 마이그레이션에서 같다', () => {
    const list = `(${FRANCHISE_CATEGORIES.map((c) => `'${c}'`).join(', ')})`;
    expect([read('schema.sql').includes(list), migration.includes(list)]).toEqual([true, true]);
  });
  it('옛 표에는 새 메뉴를 넣을 수 없고, 마이그레이션 뒤에는 옛 행을 지키며 모두 들어간다. 두 번 실행해도 같다', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(old);
    expect(() => db.exec(buildSeedSql())).toThrow(/CHECK/);
    const kept = count(db);
    expect(kept).toBeGreaterThan(100);
    db.exec(read('schema.sql') + migration);
    expect(count(db)).toBe(kept);
    db.exec(migration + buildSeedSql() + migration);
    expect(count(db)).toBe(FRANCHISE_MENUS.length);
    expect(db.prepare("SELECT count(*) n FROM sqlite_master WHERE name = 'idx_menus_category'").get()?.n).toBe(1);
  });
});
