// 내가 피하는 것(2026-12-28 음식 사진). 알레르기 확인용이 아니며 찾은 것만 알린다.
// 함께 볼 코드: src/shared/engine/avoids.ts
import { describe, expect, it } from 'vitest';
import { AVOID_PRESETS, MAX_AVOID_WORDS, MAX_AVOID_WORD_LENGTH, NO_AVOIDS, findAvoids, type Avoids } from '../src/shared/engine/avoids.ts';

describe('findAvoids', () => {
  it('피넛버터는 견과류·땅콩', () => {
    expect(findAvoids(['피넛버터 토스트'], { presets: ['nuts'], words: [] })).toEqual([{ label: '견과류·땅콩', terms: ['피넛'] }]);
  });

  it('띄어쓰기와 대소문자를 무시한다', () => {
    expect(findAvoids(['마요 네즈 소스'], { presets: ['egg'], words: [] })).toEqual([{ label: '달걀', terms: ['마요네즈'] }]);
    expect(findAvoids(['Coriander'], { presets: [], words: ['CORIANDER'] })).toEqual([{ label: 'CORIANDER', terms: ['CORIANDER'] }]);
  });

  it('직접 쓴 낱말은 그 낱말이 이름표다', () => {
    expect(findAvoids(['쌀국수', '고수'], { presets: [], words: ['고수'] })).toEqual([{ label: '고수', terms: ['고수'] }]);
  });

  it('고르지 않았거나 찾지 못하면 빈 배열', () => {
    expect(findAvoids(['피넛버터'], NO_AVOIDS)).toEqual([]);
    expect(findAvoids(['밥'], { presets: ['nuts', 'egg'], words: ['고수'] })).toEqual([]);
  });

  it('여러 이름표를 고른 순서대로, 찾은 낱말을 모두 알린다', () => {
    expect(findAvoids(['초코 아몬드', '호두'], { presets: ['choco', 'nuts'], words: [] })).toEqual([
      { label: '초콜릿·카카오', terms: ['초코'] },
      { label: '견과류·땅콩', terms: ['아몬드', '호두'] },
    ]);
  });

  it('프리셋 일곱 개와 상한', () => {
    expect(AVOID_PRESETS.map((p) => p.label)).toEqual(['초콜릿·카카오', '견과류·땅콩', '달걀', '새우·게·조개', '매운 양념', '술', '카페인']);
    expect(AVOID_PRESETS.find((p) => p.id === 'caffeine')!.terms).toEqual(['커피', '카페인', '에스프레소', '녹차', '홍차', '말차', '콜라']);
    expect([MAX_AVOID_WORDS, MAX_AVOID_WORD_LENGTH]).toEqual([10, 10]);
    expect(NO_AVOIDS).toEqual({ presets: [], words: [] });
  });
});

describe('다른 낱말에 잘못 걸리지 않는다', () => {
  const all: Avoids = { presets: AVOID_PRESETS.map((p) => p.id), words: ['우유'] };
  it.each([['채소주스'], ['야채 소주스'], ['저분자콜라겐'], ['무카페인 보리차']])('%s', (text) => {
    expect(findAvoids([text], all)).toEqual([]);
  });
  it('다른 재료의 끝과 처음을 이어 읽지 않는다', () => {
    expect(findAvoids(['참깨소', '주정'], all)).toEqual([]);
  });
  it('뺀 낱말과 진짜가 함께 있으면 진짜는 찾는다', () => {
    expect(findAvoids(['콜라겐, 콜라향'], all)).toEqual([{ label: '카페인', terms: ['콜라'] }]);
    expect(findAvoids(['채소주스, 소주'], all)).toEqual([{ label: '술', terms: ['소주'] }]);
  });
  it('직접 쓴 낱말에는 빼는 규칙을 쓰지 않는다', () => {
    expect(findAvoids(['저분자콜라겐'], { presets: [], words: ['콜라겐'] })).toEqual([{ label: '콜라겐', terms: ['콜라겐'] }]);
  });
});
