import { describe, expect, it, test } from 'vitest';
import { analyzeFoodSkinLoad } from '../src/shared/engine/skinLoadEngine.ts';
import { DEFAULT_PROFILE, type ExtractedFoodPayload } from '../src/shared/types/domain.ts';

const run = (input: Partial<ExtractedFoodPayload>) =>
  analyzeFoodSkinLoad({
    isFoodLabel: true, productName: '', rawIngredientsText: '', ingredients: ['감자'], allergyStatement: '', crossContaminationText: '',
    nutrition: { sugarGrams: null, transFatGrams: null, carbsGrams: null, fiberGrams: null }, ...input,
  }, { ...DEFAULT_PROFILE, strictDairyFree: true });
const N = '땅콩을 사용한 제품과 같은 제조시설에서 제조하고 있습니다';

describe('유제품을 놓치지 않는다', () => {
  test.each([
    '유청', '유청칼슘', '유단백', '농축유단백', '탈지유', '전지유', '탈지농축유', '유고형분', '휘핑크림', '사워크림', '요구르트', '요거트분말',
    '밀크파우더', '밀크초콜릿', '산양유', '카세인나트륨', '모차렐라', '고다', '리코타', 'cream', 'yogurt', 'ghee', 'ＷＰＩ', '천연유청분말',
  ])('원재료 %s', (name) => expect(run({ ingredients: [name] }).grade).toBe('DAIRY_BLOCKED'));

  test.each([
    `이 제품은 우유를 함유하고 있으며, ${N}`, `우유, 밀, 아몬드 함유 ${N}`, `우유 포함 ${N}`, `알레르기 유발물질: 우유, 대두 (${N})`,
    `이 제품은 ${N} 알레르기 유발물질: 우유`, `알레르기 유발물질: 우유 (${N})`, '탈지분유 함유', '유청 함유', '유단백 함유', '밀, 귀리 우유 함유',
  ])('알레르기 표시: %s', (allergyStatement) => expect(run({ allergyStatement }).grade).toBe('DAIRY_BLOCKED'));

  test.each([
    `감자, 탈지분유, 소금, ${N}`, `이 제품은 ${N} 원재료명: 감자, 탈지분유`, '감자, 유청\n분말, 소금', '감자, 우\n유, 소금', '땅콩\n버터',
  ])('원문: %s', (rawIngredientsText) => {
    expect(run({ rawIngredientsText }).grade).toBe('DAIRY_BLOCKED');
    expect(run({ rawIngredientsText, ingredients: [] }).grade).toBe('DAIRY_BLOCKED');
  });

  test.each([[['감자', `${N} 탈지분유`]], [['감자', '이 제품은 국산 감자를 사용', '탈지분유', '소금', N]], [['감자', '우유', '소금', N]]])(
    '배열: %j', (ingredients) => expect(run({ ingredients }).grade).toBe('DAIRY_BLOCKED'));

  it('교차오염 칸에 섞인 함유 표시', () =>
    expect(run({ crossContaminationText: `우유, 대두 함유. 이 제품은 ${N}` }).axes.dairy).toBe(15));
});

describe('교차오염 안내는 점수를 올리지 않는다', () => {
  const notices = [
    '우유를 사용한 제품과 같은 공장에서 제조', '우유를 사용한 제품과 같은 생산시설에서 제조', '우유를 사용한 제품과 동일한 제조시설에서 제조',
    '우유를 사용한 제품과 제조시설을 공유', '우유가 혼입되었을 가능성이 있습니다', '우유 혼입이 가능합니다', '우유 혼입 가능성 있음',
    '이 제품은 우유를 사용한 제품과 같 은 제 조 시 설 에서 제조', '이 제품은 우유,\n땅콩을 사용한 제품과 같은 제조시설에서 제조',
    '이 제품은 우유를 사용한 제품과 같은 제조시설에서 제조 밀, 대두 함유', '우유, 땅콩을 사용한 제품과 같은 제조시설에서 제조',
    '우유 함유 제품과 같은 제조시설에서 제조',
    '우유 0.1%를 사용한 제품과 같은 시설에서 제조',
    '이 제품은 계란, 우유, 조개류(굴, 전복, 홍합 포함)를 사용한 제품과 같은 시설에서 제조하고 있습니다',
  ];
  test.each(notices)('%s', (notice) => {
    for (const result of [run({ allergyStatement: notice }), run({ rawIngredientsText: notice }), run({ crossContaminationText: notice }), run({ ingredients: ['감자', notice] })]) {
      expect([result.axes.dairy, result.hasCrossContaminationDairy]).toEqual([0, true]);
    }
  });
});

it('문법에 맞지 않는 글은 안내문으로 지우지 않는다', () =>
  expect(run({ rawIngredientsText: '감자, 탈지분유 위생적인 같은 제조시설에서 제조' }).grade).toBe('DAIRY_BLOCKED'));

test.each(['우유, ', '우유,', '우유', '탈 ', '(', '같은 제조시설 ', '이 제품은 우유, ', '우\n', '\n', '우유와 ', '우유\n', '알레르기 ', '알레르기: 우유, ', '크림', '아몬드밀크'])(
  '악성 반복 입력 %j도 1초 안에 끝난다', (unit) => {
    const started = performance.now();
    try {
      run({ rawIngredientsText: unit.repeat(Math.floor(6000 / unit.length)), ingredients: Array<string>(200).fill(unit.repeat(Math.floor(1000 / unit.length))) });
    } catch { /* 근거 부족 오류는 여기서 관심사가 아니다 */ }
    expect(performance.now() - started).toBeLessThan(1000);
  }, 60_000);

describe('유제품이 아닌 단어', () => {
  test.each(['천연유래향료', '자연유래색소', '천연유화제', '코코넛크림분말', '두유크림', '팜유 지방산에스테르', '우유 무첨가', '밀크씨슬'])('%s', (name) =>
    expect(run({ ingredients: ['감자', name] }).axes.dairy).toBe(0));
  it('귀리우유 함유', () => expect(run({ allergyStatement: '귀리우유 함유' }).axes.dairy).toBe(0));
});

describe('두 번째 리뷰에서 찾은 미탐', () => {
  test.each([
    '아몬드 밀크초콜릿', '코코넛 밀크초콜릿', '아몬드밀크초콜릿', '땅콩 버터쿠키', '아몬드 버터', '땅콩 버터', 'almond milk chocolate',
    '크림', '동물성크림', '아이스크림', '저지방유', '무지방유', '유제품', '유가공품', '유장분말', '카제이네이트', '카세이네이트', '락토오스', '락트알부민',
    '초유', '마스카포네', '고르곤졸라', '까망베르', '파르메산', '요쿠르트', 'mozzarella', 'parmesan', 'cheddar', 'kefir',
    '저지방우\n유', '발효버\n터', '크림치\n즈', '국산원\n유',
  ])('%j', (name) => {
    expect(run({ ingredients: ['감자', name] }).grade).toBe('DAIRY_BLOCKED');
    expect(run({ ingredients: [], rawIngredientsText: `감자, ${name}` }).grade).toBe('DAIRY_BLOCKED');
  });
  test.each([
    `밀, 대두, 우유 ${N}`, `알레르기 유발물질: 밀, 우유 ${N}`, `이 제품은 우유를 함유한 제품으로 ${N}`, `우유, 대두 함유 제품입니다 ${N}`,
    `이 제품은 우유가 들어 있으며 ${N}`, `본 제품은 우유를 원료로 사용하였으며 ${N}`, `우유, 대두,\n${N}`, `감자, 소금, 우유 ${N}`, 'Contains dairy',
  ])('%j', (text) => {
    expect(run({ allergyStatement: text }).grade).toBe('DAIRY_BLOCKED');
    expect(run({ rawIngredientsText: text }).grade).toBe('DAIRY_BLOCKED');
  });
  test.each(['탈지분유 함유', '유청 함유'])('교차오염 칸: %s', (crossContaminationText) =>
    expect(run({ crossContaminationText }).axes.dairy).toBeGreaterThan(0));
  test.each(['분유를 사용한 제품과 같은 시설에서 제조', '치즈, 버터를 사용한 제품과 같은 시설에서 제조'])('교차오염 칸의 유제품: %s', (crossContaminationText) =>
    expect(run({ crossContaminationText })).toMatchObject({ hasCrossContaminationDairy: true, axes: { dairy: 0 } }));
  test.each(['이 제품은 알류(가금류), 우유, 대두를 사용한 제품과 같은 제조시설에서 제조', '우유를 사용한 제품과 같은 작업장에서 제조', '본 제품은 우유 및 땅콩을 취급하는 제품과 같은 설비에서 제조'])(
    '안내문: %s', (text) => expect(run({ allergyStatement: text })).toMatchObject({ hasCrossContaminationDairy: true, axes: { dairy: 0 } }));
});

describe('세 번째 리뷰(퍼징)에서 찾은 미탐', () => {
  const texts = [
    '알류(가금류에 한함, 우유, 메밀, 땅콩, 대두, 밀, 조개류(굴, 전복, 홍합 포함) 함유', '알류(계란, 우유), 대두 함유', '난류(전란, 탈지분유), 소금',
    '저지방우 유', '조제분 유', '가공버 터', '우 유를 함유', '우\n유함유', '우​유', '탈지분­유', '탈지분-\n유', 'mil k',
    '대두 유단백', '대두유단백, 소금', '대두 유크림', '완두 유단백', '유지방 산도조절제', '유지방산도조절제', 'cappuccino milk powder', 'americano milk powder',
    '유성분', '유음료', '가공유', '살균유', '멸균유', '농축유', '유분말', '유칼슘', '젖당', '양젖', '야쿠르트', '요구루트', '케피르', '까제인', '모짤렐라',
    '페타', '에멘탈', '그라나파다노', '페코리노', '커티지', 'mpc', 'ricotta', 'gouda', 'brie', 'lactalbumin', 'lactoferrin', 'curd',
  ];
  test.each(texts)('%j', (text) => {
    expect(run({ rawIngredientsText: text }).grade).toBe('DAIRY_BLOCKED');
    expect(run({ ingredients: ['감자', text] }).grade).toBe('DAIRY_BLOCKED');
    expect(run({ allergyStatement: text }).grade).toBe('DAIRY_BLOCKED');
  });
  test.each(['우유/대두 함유', '우유 및 대두 함유', '우유 2% 함유', '우유(국산) 함유', '저지방우유 함유', '함유: 우유, 대두', '우유, 대두, 쇠고기, 글루텐 함유'])('교차오염 칸: %s', (text) => {
    expect(run({ crossContaminationText: text }).grade).toBe('DAIRY_BLOCKED');
    expect(run({ crossContaminationText: `${text}. 이 제품은 ${N}` }).grade).toBe('DAIRY_BLOCKED');
  });
  test.each(['우유/땅콩을 사용한', '우유를 이용한', '우유를 원료로 한', '우유, 갑각류(새우, 게)를 사용한'])('안내문: %s', (x) =>
    expect(run({ allergyStatement: `이 제품은 ${x} 제품과 같은 제조시설에서 제조` })).toMatchObject({ axes: { dairy: 0 }, hasCrossContaminationDairy: true }));
  test.each(['두유음료', '두유분말', '가공유지', 'bean curd', '강원 유자', '새우 유래 추출물', '팜유지방산에스테르'])('유제품 아님: %s', (name) =>
    expect(run({ ingredients: ['감자', name] }).axes.dairy).toBe(0));
  test.each(['알류(', '우유제조라인', '우유 혼입 가능 ', '알류(우유', '함유: 우유 '])('악성 반복 %j도 1초 안에 끝난다', (unit) => {
    const started = performance.now();
    try { run({ rawIngredientsText: unit.repeat(Math.floor(6000 / unit.length)), ingredients: Array<string>(200).fill(unit.repeat(Math.floor(1000 / unit.length))) }); } catch { /* 근거 부족 */ }
    expect(performance.now() - started).toBeLessThan(1000);
  }, 30_000);
});

describe('조합 검사', () => {
  const terms = ['우유', '탈지분유', '유청분말', '카제인나트륨', '버터', '치즈', '생크림', '연유', '유당', '농축유단백', '전지분유', '발효유', '크림', '요구르트', 'whey'];
  const shapes = ['{}', '{} 5%', '{}(국산)', '초콜릿({}, 설탕)', '[{}]', '{}/소금', '{}·소금', '소금 {}', '혼합{}', '{}를 함유', '{}함유', '가공{}', '{}\n소금', '＊{}', '{}:호주산'];
  const contexts = ['{}', '감자, {}, 소금', '감자, {} ' + N, `이 제품은 ${N}. 원재료명: {}`, '{}. 이 제품은 ' + N, `감자, {}, 소금, ${N}`, `${N} {}`];
  it('유제품 단어·표기·문맥의 모든 조합을 차단한다', () => {
    const missed: string[] = [];
    for (const t of terms) for (const s of shapes) for (const c of contexts) {
      const text = c.replace('{}', s.replace('{}', t));
      for (const input of [{ rawIngredientsText: text }, { ingredients: ['감자', text] }, { allergyStatement: text }]) {
        if (run(input).grade !== 'DAIRY_BLOCKED') missed.push(JSON.stringify(input));
      }
    }
    expect(missed).toEqual([]);
  }, 60_000);
});

describe('네 번째 리뷰에서 찾은 미탐', () => {
  const blocked = (input: Partial<ExtractedFoodPayload>) => expect(run(input).grade).toBe('DAIRY_BLOCKED');
  test.each([
    '감자, 우유\n무첨가: 보존료, 색소', '대두, 우유 무첨가: 보존료', 'Egg: No Milk: Yes', 'contains milk free range egg',
    '감자, 소금, 우유 같은 제조시설에서 제조', '밀, 우유 함유 제품 같은 제조시설에서 제조',
    '치\n즈소스', '버\n터플레이버', '우 유맛분말', '밀\n크쉐이크', '탈지분-\r\n유', '탈지분- \n유', '탈지분‐\n유', 'but\nter', '우\u0000유',
    'Contains: wheat soy milk', 'contains wheat almond milk egg', 'sugar peanut butter flour',
    '커드', '할루미', '조제유', '커스터드', 'lactoglobulin', 'wph', 'feta', 'mascarpone',
  ])('%j', (text) => {
    blocked({ rawIngredientsText: text });
    blocked({ ingredients: ['감자', text] });
    blocked({ allergyStatement: text });
  });
  it('필드를 넘어 부정 표현을 잇지 않는다', () => blocked({ allergyStatement: '대두, 우유', crossContaminationText: '불포함' }));
  it('배열의 앞 항목을 안내문으로 삼키지 않는다', () => blocked({ ingredients: ['우유', '땅콩을 사용한 제품과 같은 제조시설에서 제조 냉장보관'] }));
  test.each([`감자, 치\n즈소스 ${N}`, `감자, but\nter ${N}`, `이 제품은 ${N}. 원재료명: 버\n터맛`])('안내문과 함께 있는 배열 항목의 줄바꿈: %j', (item) => blocked({ ingredients: ['감자', item] }));
  it('함유 표시 뒤의 배열 항목을 안내문으로 삼키지 않는다', () => blocked({ ingredients: ['이 제품은 대두 함유', '우유', N] }));
  it('교차오염 칸의 정상 안내는 하위 설정을 켜야 차단한다', () => {
    for (const crossContaminationText of ['치즈, 버터를 사용한 제품과 같은 시설에서 제조', `이 제품은 우유, ${N}`]) expect(run({ crossContaminationText }).grade).toBe('CLEAN');
  });
  it('둘로 쪼개진 배열 항목', () => blocked({ ingredients: ['감자', '탈지분', '유'] }));
  test.each(['우유가 들어 있습니다', '[알레르기 유발물질] 우유, 대두', '탈지분유 첨가', 'allergens: milk', '우유, 땅콩'])('교차오염 칸: %s', (crossContaminationText) => blocked({ crossContaminationText }));
  test.each(['원재료명:', '원재료명 및 함량', '알레르기 유발물질:'])('제목만 있는 라벨 %s은 판정하지 않는다', (rawIngredientsText) =>
    expect(() => run({ ingredients: [], rawIngredientsText })).toThrow());
});

// 쌀·튀김·감자칩을 점수에 넣으면서 더한 말이 유제품 탐지를 가리지 않는지 확인한다(2026-12-21).
describe('쌀·튀김·감자칩과 함께 있는 유제품', () => {
  const neighbors = ['쌀', '멥쌀', '쌀가루', '찹쌀가루', '현미쌀', '보리쌀', '쌀겨', '쌀눈', '쌀식초', '유탕면', '유탕처리', '비유탕면', '튀김', '튀긴', '튀김가루', '튀김용', '감자, 해바라기유', '감자, 대두유'];
  const terms = ['우유', '유청', '유당', '분유', '탈지분유', '유청분말', '카제인나트륨', '버터', '치즈', '크림', '밀크'];
  it('어떤 순서와 구분으로 붙어도 점수와 차단을 놓치지 않는다', () => {
    const missed: string[] = [];
    for (const near of neighbors) for (const t of terms) for (const gap of [', ', ' ', '', '\n']) for (const text of [near + gap + t, t + gap + near]) {
      for (const input of [{ rawIngredientsText: text, ingredients: [] }, { ingredients: text.split(', ') }, { allergyStatement: `${text} 함유` }]) {
        const result = run(input);
        if (result.grade !== 'DAIRY_BLOCKED' || result.axes.dairy === 0) missed.push(JSON.stringify(input));
      }
    }
    expect(missed).toEqual([]);
  }, 30_000);
  test.each([['쌀, 탈지분유', 29], ['감자, 해바라기유, 유청분말', 29], ['우유탕종', 29], ['우 유 탕면', 29], ['분 유\n탕면', 29], ['튀김 유 당', 29]])('%j의 유제품 점수는 %i', (rawIngredientsText, dairy) =>
    expect(run({ rawIngredientsText, ingredients: [] })).toMatchObject({ grade: 'DAIRY_BLOCKED', axes: { dairy } }));
  test.each(['쌀, 정제수', '감자, 해바라기유, 정제소금', '유탕면', '비유탕면', '튀김가루', '현미쌀, 유자'])('%s에는 유제품이 없다', (rawIngredientsText) =>
    expect(run({ rawIngredientsText, ingredients: [] })).toMatchObject({ grade: 'CLEAN', axes: { dairy: 0 } }));
  test.each(['쌀 ', '현미쌀', '유 탕 ', '튀 김 ', '감자, 해바라기유, ', '감자(', '생 감자 '])('반복 입력 %j도 1초 안에 끝난다', (unit) => {
    const started = performance.now();
    run({ rawIngredientsText: unit.repeat(Math.floor(6000 / unit.length)), ingredients: Array<string>(200).fill(unit.repeat(Math.floor(1000 / unit.length))) });
    expect(performance.now() - started).toBeLessThan(1000);
  }, 30_000);
});

describe('차단 모드 안전망', () => {
  const off = { ...DEFAULT_PROFILE, strictDairyFree: false };
  const payload = { isFoodLabel: true, productName: '', rawIngredientsText: '', ingredients: ['감자', '강원 유자'], allergyStatement: '', crossContaminationText: '', nutrition: { sugarGrams: null, transFatGrams: null, carbsGrams: null, fiberGrams: null } };
  it('의심 표기는 차단 모드에서만 막고 점수는 올리지 않는다', () => {
    expect(analyzeFoodSkinLoad(payload, off)).toMatchObject({ grade: 'CLEAN', axes: { dairy: 0 } });
    expect(analyzeFoodSkinLoad(payload, { ...off, strictDairyFree: true })).toMatchObject({ grade: 'DAIRY_BLOCKED', axes: { dairy: 0 }, dairySuspected: true });
  });
  test.each(['감자', '카카오매스', '카카오버터', '코코넛밀크', '두유', '땅콩버터', '천연유래향료', '대두', '현미유', '포도씨유', '올리브유', '해바라기유', '대두유', '옥수수유', '참기름', '정제수', '이산화규소', '비타민E', '유화제', '젖산칼슘', '콩기름', '유기농설탕', '산도조절제', '두유분말', '계란', '유자청', '혼합과일농축액'])(
    '흔한 비유제품 %s은 막지 않는다', (name) => expect(run({ ingredients: ['감자', name, '소금'], rawIngredientsText: `감자, ${name}, 소금` }).grade).not.toBe('DAIRY_BLOCKED'));
});

describe('조합 검사 2', () => {
  const terms = ['우유', '탈지분유', '유청분말', '카제인나트륨', '버터', '치즈', '생크림', '연유', '유당', '요구르트', '크림', '밀크'];
  const breaks = [' ', '\n', '\r\n', '-\n', '- \n', '‐\n', '​', '­', '\t', ' ', '　', '\u0000'];
  const suffixes = ['', '분말', '소스', '맛', '를 함유', ' 5%', '(국산)'];
  it('어느 글자 사이에서 끊겨도 차단한다', () => {
    const missed: string[] = [];
    for (const t of terms) for (const b of breaks) for (const s of suffixes) for (let i = 1; i < t.length; i++) {
      const text = t.slice(0, i) + b + t.slice(i) + s;
      for (const input of [{ rawIngredientsText: `감자, ${text}, 소금` }, { ingredients: ['감자', text, '소금'] }, { allergyStatement: text }, { rawIngredientsText: `감자, ${text} ${N}` }]) {
        if (run(input).grade !== 'DAIRY_BLOCKED') missed.push(JSON.stringify(input));
      }
    }
    expect(missed).toEqual([]);
  }, 60_000);
});

describe('다섯 번째 리뷰에서 찾은 미탐', () => {
  const blocked = (input: Partial<ExtractedFoodPayload>) => expect([JSON.stringify(input), run(input).grade]).toEqual([JSON.stringify(input), 'DAIRY_BLOCKED']);
  const F = '땅콩을 사용한 제품과 같은 제조시설에서 제조';
  test.each([`우유, 대두 / ${F}`, `알레르기 유발물질: 대두, 우유/${F}`, `대두, 우유·${F}`, `밀, 우유 및 ${F}`, `밀, 우유, ${F}`, `우유와 ${F}`])('주어 없는 안내문: %s', (text) => {
    blocked({ allergyStatement: text });
    blocked({ rawIngredientsText: text });
  });
  it('줄을 넘어 빗금으로 이어진 원재료', () => blocked({ rawIngredientsText: `감자, 식염\n정제수/설탕/우유/${F}하고 있습니다` }));
  test.each([
    '동식물성크림', '동·식물성크림', '동물성·식물성크림', '동물성 식물성크림', '비식물성크림',
    '│ 설탕, 탈지분 │\n│ 유, 식염 │', '| 설탕, 탈지분 |\n| 유, 식염 |', '탈지분•유', '탈지분ㆍ유', '탈지️분유', '우͏유', '탈지ㅤ분유',
    'mi1k powder', 'Iactose', '1actose', 'y0gurt', 'caseln', 'M.I.L.K', 'm i l k',
    '시유', '부라타', '그뤼에르', '에담', '콜비', '프로볼로네', '파니르', '쿼크', '스키르', '크렘프레슈', '카페라떼', '판나코타',
    'quark', 'paneer', 'skyr', 'provolone', 'halloumi', 'burrata', 'edam', 'latte',
  ])('%j', (text) => {
    blocked({ rawIngredientsText: text });
    blocked({ ingredients: ['감자', text] });
    blocked({ allergyStatement: text });
  });
  test.each([[['설탕', '저지방우', '유(국산)']], [['설탕', '카제', '인나트륨(호주산)']], [['설탕', '탈지', '분', '유 5%']], [['설탕', '탈지분', '유ㆍ식염']], [['설탕', '우', '유 소금 식염']], [['설탕', '치', '즈·식염']], [['but', 'ter salt']], [['설탕', '탈지분', '유식염']], [['카제인', '나트륨식염']]])('배열 %j', (ingredients) => blocked({ ingredients }));
  it('필드 사이에서 끊긴 단어', () => {
    blocked({ rawIngredientsText: '설탕, 식염, 우', ingredients: [], allergyStatement: '유 함유' });
    blocked({ ingredients: ['설탕', '우'], allergyStatement: '유 함유' });
  });
  it('주어가 있는 안내문은 하위 설정을 켜야 차단한다', () => {
    for (const x of ['우유/땅콩', '우유 및 땅콩', '우유, 땅콩', '우유·땅콩']) expect(run({ allergyStatement: `이 제품은 ${x}을 사용한 제품과 같은 제조시설에서 제조` }).grade).toBe('CLEAN');
  });
  test.each([['대두유', '당류가공품'], ['현미유', '당근'], ['포도씨유', '당절임'], ['식물성크림', '설탕'], ['edamame', 'salt'], ['coconut milk', 'sugar'], ['oil', 'lemon'], ['비타민C', '구연산']])('오탐 아님: %s, %s', (a, b) => {
    for (const input of [{ ingredients: [a, b] }, { rawIngredientsText: `${a}, ${b}`, ingredients: [] }]) expect(run(input).grade).not.toBe('DAIRY_BLOCKED');
  });
});
