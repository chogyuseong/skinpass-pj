/**
 * 피부 부하 점수 엔진. 같은 입력이면 항상 같은 결과를 내는 순수 함수이며 앱과 서버가 함께 쓴다.
 *
 * 전체 흐름(analyzeFoodSkinLoad)
 *   1. 정리     normalizeText로 글자를 정리한다
 *   2. 분리     "같은 제조시설" 같은 교차오염 안내를 떼어낸다(점수에 넣지 않기 위해서)
 *   3. 가리기   유제품이 아닌 단어를 가리고, "우유 함유" 같은 표시를 따로 모은다
 *   4. 채점     유제품·당·탄수화물·지방 4축을 각각 계산한다
 *   5. 판정     합계와 시너지로 등급을 정하고, 차단 모드면 이중 안전망까지 확인한다
 *
 * 어디를 고치면 되나
 * - 배점과 상한: dairyTaxonomy.ts의 base/topThree, 이 파일의 AXIS_LIMITS와 score* 함수
 * - 등급 경계: gradeFromTotal
 * - 시너지 조건: synergyFor (외식 메뉴 시드도 같은 조건으로 계산한다)
 * - 교차오염 안내 문구: NOTICE, FACILITY_OBJECT
 * - 안내 팁: TIPS, SKIN_TYPE_TIPS
 *
 * 반드시 지킬 것
 * - 이 앱의 가장 나쁜 오류는 우유가 있는데 차단하지 않는 것이다. 확실하지 않으면 경고하는 쪽을 고른다.
 * - 정규식에 반복(*, +)을 더할 때는 긴 입력에서 멈추지 않는지 확인한다. 실제로 멈춘 적이 있다.
 * - 고치기 전에 실패하는 테스트를 먼저 쓰고, 고친 뒤 npx vitest run으로 전체를 확인한다.
 */

import {
  AXIS_KEYS, type AxisKey, type AxisScores, type ExtractedFoodPayload, type SkinLoadResult,
  type SkinProfile, type SkinType, type TriggerMatch, type VerdictGrade,
} from '../types/domain.ts';
import {
  CARB_GROUPS, DAIRY_GROUPS, DAIRY_TERMS, FAT_GROUPS, MAX_TERM, SUGAR_GROUPS, findTerms, maskSafeTokens, normalizeText, type KeywordGroup,
} from './dairyTaxonomy.ts';

// 축마다 받을 수 있는 최대 점수. 합은 110이며 총점은 100에서 자른다.
export const AXIS_LIMITS: AxisScores = { dairy: 35, sugar: 35, carb: 20, fat: 20 };
export const SYNERGY_LABEL = '유제품과 당이 함께 많음';
const SYNERGY_POINTS = 15;

/** 판정 근거가 없을 때 0점(CLEAN)으로 안내하지 않기 위한 오류 */
export class InsufficientLabelDataError extends Error {
  constructor() {
    super('원재료명이나 영양성분표가 잘 보이도록 가까이서 다시 촬영해 주세요');
    this.name = 'InsufficientLabelDataError';
  }
}

export interface PersonalTrigger {
  axis: AxisKey;
  message: string;
}

// ── 교차오염 안내를 찾는 정규식 조각 ──
// loose는 글자 사이에 공백이 있어도 맞게 한다("같 은 제 조 시 설"). 여러 조각을 이어 붙여 NOTICE를 만든다.
const loose = (word: string) => [...word].join('\\s*');
const anyOf = (...words: string[]) => `(?:${words.map(loose).join('|')})`;

const PLACE = anyOf('시설', '공장', '라인', '설비', '작업장', '공정');
const MAKE = anyOf('제조', '생산');
// "같은 제조시설", "제조 라인", "제조시설을 공유"
const FACILITY = `(?:${anyOf('같은', '동일한', '동일')}\\s*(?:${MAKE}\\s*)?${PLACE}|${MAKE}\\s*${loose('라인')}|${MAKE}\\s*${PLACE}\\s*을?\\s*${loose('공유')})`;
// 핵심 구절 뒤의 서술어("에서 제조하고 있습니다"). 여기까지만 안내문으로 보고 그 뒤는 원재료로 남긴다.
const FACILITY_TAIL = `(?:\\s*(?:에서|을|를|에))?(?:\\s*${anyOf('제조', '생산', '가공', '포장', '공유')})?(?:\\s*(?:하고|되고|된|한))?(?:\\s*(?:있습니다|있음|합니다|됩니다|하였습니다|되었습니다|함|됨))?`;
// "혼입 가능", "혼입될 수 있습니다"
const MIXED = `${loose('혼입')}\\s*(?:이|될|되었을|된)?\\s*(?:수|가능성|가능|우려)\\s*(?:이|도)?\\s*(?:있습니다|있음|합니다|함)?`;
/** 교차오염 안내의 핵심 구절과 서술어. 뒤따르는 글은 원재료일 수 있어 포함하지 않는다. */
const NOTICE = new RegExp(`${FACILITY}${FACILITY_TAIL}|${MIXED}`, 'g');

// ── 알레르기·함유 표시를 찾는 정규식 조각 ──
// 알레르기 물질 이름. 앞에 한글이 붙어 있으면 다른 단어의 일부로 보고 제외한다.
const ALLERGEN_WORDS = '갑각류|글루텐|가금류|알류|계란|달걀|난류|우유|유제품|메밀|땅콩|대두|밀|고등어|게|새우|돼지고기|복숭아|토마토|아황산류|호두|닭고기|쇠고기|소고기|오징어|조개류|잣|아몬드|캐슈넛|피스타치오|견과류|참깨|키위|굴|전복|홍합|생선';
const ALLERGEN = `(?<![가-힣])(?:${ALLERGEN_WORDS})`;
// 같은 단어가 두 번 들어가면 되돌아보기 경우의 수가 지수적으로 늘어나므로 중복을 없앤다.
const ITEM_WORDS = [...new Set([...ALLERGEN_WORDS.split('|'), ...DAIRY_GROUPS.flatMap((g) => g.terms)])].sort((x, y) => y.length - x.length);
const ITEM = `(?<![가-힣a-z])(?:${ITEM_WORDS.join('|')})`;
// 반복 횟수를 제한해 긴 입력에서 정규식이 폭주하지 않게 한다.
const ITEM_LIST = `${ITEM}(?:\\s*[,·、]\\s*${ITEM}){0,30}`;
// "우유 함유 제품과 같은 시설"은 함유 표시가 아니라 교차오염 안내의 일부다.
const DECLARED = '(?:함유|포함)(?!\\s*(?:제품|상품|한|된|하는))(?:\\s*하고\\s*있(?:으며|습니다|고)|\\s*되어\\s*있(?:으며|습니다))?';
// "밀, 우유 함유" 또는 "알레르기 유발물질: 밀, 우유". 원재료가 아니라 알레르기 표시로 다룬다.
const DECLARATION = new RegExp(
  `${ITEM_LIST}\\s*(?:을|를|이|가)?\\s*${DECLARED}|알(?:레르기|러지|레르겐)[^:,\\n]{0,12}:\\s*${ITEM_LIST}`, 'g');
const SUBJECT = '(?:이|본|해당)\\s*(?:제품|상품)은';
const SUBJECT_PATTERN = new RegExp(SUBJECT);
const MILK = /우유|유제품|milk/;
// "우유 무첨가"처럼 우유가 없다는 표시. 같은 줄에서 끝나야만 인정한다.
// "우유\n무첨가: 색소"를 부정으로 읽으면 우유를 놓치므로 조건을 느슨하게 바꾸지 않는다.
const MILK_NEGATED = /(?:우유|유제품)[ \t]*(?:미함유|불포함|무첨가|없음)(?=[ \t]*(?:$|[,.)\]]))|^[ \t]*(?:milk[- ]free|no milk)[ \t]*$/gm;
// 제목만 읽힌 라벨을 판정 근거로 보지 않는다.
const HEADINGS = /원재료명?(?:\s*및\s*함량)?|알(?:레르기|러지|레르겐)\s*(?:유발)?\s*(?:물질|성분|표시|정보)?|영양\s*(?:성분|정보)|ingredients|allergens?/gi;
// 글자가 하나라도 있는지. 기호만 남은 조각을 원재료로 세지 않기 위해 쓴다.
const hasLetters = (text: string) => /[가-힣a-z]/i.test(text);

// pattern이 마지막으로 나온 곳의 끝 위치. 없으면 0.
const lastMatchEnd = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].reduce((_, m) => m.index + m[0].length, 0);

/**
 * "우유 및 땅콩을 사용한 제품과" + (같은 제조시설) 형태만 안내문으로 인정한다.
 * 이 문법에 맞지 않는 글은 원재료나 함유 표시일 수 있어 남긴다. 놓치는 것보다 과잉 경고가 안전하다.
 */
const OBJECT_TAIL = '\\s*(?:[\\d.]+\\s*%)?\\s*(?:등)?';
const FACILITY_TAIL_OF_OBJECT =
  '(?:\\s*(?:와|과)|(?:을|를|이|가|의)?\\s*(?:(?:원료로\\s*)?(?:사용|이용|취급|함유|포함|제조|생산)?(?:한|하는|된)?)?' +
  '\\s*(?:다른\\s*)?(?:제품|식품|상품|원료|품목)(?:들)?\\s*(?:과|와))\\s*(?:함께)?\\s*$';
// 물질 여러 개를 "및", "/", "·"로 이은 목적어는 안내문임이 확실할 때(주어가 있거나 교차오염 칸)만 통째로 인정한다.
// 주어가 없으면 "우유, 대두 / 땅콩을 사용한…"처럼 앞부분이 함유 표시일 수 있어 마지막 하나만 안내문으로 본다.
const ONE_ITEM = `${ITEM}${OBJECT_TAIL}`;
const MANY_ITEMS = `${ITEM}(?:\\s*(?:및|또는|와|과|·|/)\\s*${ITEM}){0,20}${OBJECT_TAIL}`;
const FACILITY_OBJECT = { one: new RegExp(ONE_ITEM + FACILITY_TAIL_OF_OBJECT), many: new RegExp(MANY_ITEMS + FACILITY_TAIL_OF_OBJECT) };
const MIXED_TAIL_OF_OBJECT = '(?:이|가|의)?\\s*$';
const MIXED_OBJECT = { one: new RegExp(ONE_ITEM + MIXED_TAIL_OF_OBJECT), many: new RegExp(MANY_ITEMS + MIXED_TAIL_OF_OBJECT) };

/** 교차오염 안내를 찾는 범위. 원재료 배열을 이어 붙인 글에서는 앞 항목을 안내문으로 삼키지 않는다. */
type Scope = 'text' | 'joinedArray' | 'crossField';
// 쉼표로 이어진 이름만 있는지 확인하는 정규식
const leadingList = (word: string) => new RegExp(`^\\s*(?:${word}\\s*,\\s*)*$`);
const LEADING_LIST: Record<Scope, RegExp | null> = { text: leadingList(ALLERGEN), joinedArray: null, crossField: leadingList(ITEM) };
const SUBJECT_THEN_ALLERGENS = new RegExp(`${SUBJECT}\\s*(?:${ALLERGEN}\\s*,\\s*)*$`);

// 안내문의 목적어를 찾을 때 되돌아보는 글자 수. 늘리면 긴 입력에서 느려진다.
const NOTICE_WINDOW = 200;

// 안내문이 어디서 시작하는지 찾는다. 잘못 앞당기면 원재료가 지워져 우유를 놓치는 가장 위험한 함수다.
// before: 핵심 구절 앞의 글, core: 핵심 구절, 반환값: before 안에서 안내문이 시작하는 위치
function noticeStart(before: string, core: string, scope: Scope): number {
  // 안내문은 앞 문장이나 앞의 함유 표시를 넘어가지 않는다.
  const floor = Math.max(
    lastMatchEnd(before, /\n|[。;]|\.(?!\d)/g),
    lastMatchEnd(before, new RegExp(`${DECLARED}\\s*,?`, 'g')),
  );
  const segment = before.slice(floor);
  // 안내 구절은 짧다. 끝부분만 보아 긴 원재료 목록에서도 빠르게 끝난다.
  const tailStart = Math.max(0, segment.length - NOTICE_WINDOW);
  const certain = scope === 'crossField' || SUBJECT_PATTERN.test(segment);
  const object = (/^혼/.test(core) ? MIXED_OBJECT : FACILITY_OBJECT)[certain ? 'many' : 'one'].exec(segment.slice(tailStart));
  // 문법에 맞는 목적어가 없으면 앞의 글을 하나도 지우지 않는다.
  if (!object) return before.length;
  const objectIndex = tailStart + object.index;
  const head = segment.slice(0, objectIndex);
  // 앞이 알레르기 물질 이름뿐이면 목록 전체가 안내문이다("우유, 땅콩을 사용한 제품과").
  if (LEADING_LIST[scope]?.test(head)) return floor;
  // "이 제품은 우유, 땅콩을…"이면 주어부터, 아니면 바로 앞의 목적어부터 안내문으로 본다.
  const subject = SUBJECT_THEN_ALLERGENS.exec(head);
  return floor + (subject ? subject.index : objectIndex);
}

/** 2단계: 교차오염 안내만 앞뒤 경계를 정해 잘라내고 나머지 글은 남긴다. */
export function isolateCrossContamination(text: string, scope: Scope = 'text'): { clean: string; cross: string; ambiguous: string } {
  // 줄바꿈으로 나뉜 안내문은 "이 제품은"으로 시작했을 때만 이어 붙인다. 아니면 앞줄은 원재료 목록일 수 있다.
  const joined = text
    .replace(/(조개류|알류|난류|아황산류|갑각류)\s*\(([^()\n]{0,60})\)/g, (whole, name: string, inner: string) => (findTerms(inner, DAIRY_GROUPS).length > 0 ? whole : name))
    .replace(new RegExp(`${SUBJECT}[^.]*`, 'g'), (notice) => notice.replace(/([,·을를과와한은는및])\s*\n\s*/g, '$1 '));
  const cross: string[] = [];
  // 주어 없이 쉼표로 이어져 안내문인지 함유 표시인지 확실하지 않은 부분. 점수에는 넣지 않고 안전망에만 넘긴다.
  const ambiguous: string[] = [];
  let clean = '';
  let cursor = 0;
  // 안내문이 여러 번 나올 수 있으므로 앞에서부터 하나씩 잘라낸다. cursor는 처리가 끝난 위치다.
  for (const m of joined.matchAll(NOTICE)) {
    const before = joined.slice(cursor, m.index);
    const start = cursor + noticeStart(before, m[0], scope);
    clean += `${joined.slice(cursor, start)}\n`;
    cursor = m.index + m[0].length;
    const notice = joined.slice(start, cursor);
    cross.push(notice);
    if (scope !== 'crossField' && !SUBJECT_PATTERN.test(notice) && notice.includes(',')) ambiguous.push(notice.slice(0, notice.lastIndexOf(',')));
  }
  return { clean: (clean + joined.slice(cursor)).trim(), cross: cross.join('\n'), ambiguous: ambiguous.join('\n') };
}

/** OCR이 안내 문장을 쉼표로 쪼개 배열에 넣은 경우까지 분리한다. */
function isolateFromIngredients(items: string[]): { kept: string[]; cross: string; texts: string[] } {
  // 앞 항목에서 시작된 안내문이 없으면, 한 항목 안에서 끝나는 안내문은 그 항목만 보고 판단한다.
  const cross: string[] = [];
  // 항목으로 나누기 전의 글. 줄바꿈에서 쪼개진 단어를 안전망이 볼 수 있게 남긴다.
  const texts: string[] = [];
  let subjectSeen = false;
  const rest = items.flatMap((item) => {
    const alone = isolateCrossContamination(item);
    if (!subjectSeen && alone.cross) {
      cross.push(alone.cross);
      texts.push(alone.clean, alone.ambiguous);
      return splitIngredients(alone.clean).filter(hasLetters);
    }
    subjectSeen ||= SUBJECT_PATTERN.test(item);
    return [item];
  });
  const joined = isolateCrossContamination(rest.join(', '), 'joinedArray');
  return { kept: joined.cross ? splitIngredients(joined.clean) : rest, cross: [...cross, joined.cross].join('\n'), texts: [...texts, joined.clean, joined.ambiguous] };
}

// 안전망 전용: 공백, 하이픈, 표의 선, 글머리 기호를 없앤다. 가운뎃점(·)과 쉼표는 원재료를 나누므로 남긴다.
const compact = (text: string) => text.replace(/[\s\-‐-―─-╿|•ㆍᆞ]+|\p{Default_Ignorable_Code_Point}/gu, '');

// 글자 인식에서 자주 헷갈리는 0과 o, 1과 i와 l을 같은 글자로 본다. 짧은 단어는 우연히 맞기 쉬워 4자부터 본다.
const fold = (text: string) => text.replace(/0/g, 'o').replace(/[1i|]/g, 'l');
const FOLDED_ENGLISH = [...DAIRY_TERMS].filter((t) => /^[a-z]{4,}$/.test(t)).map(fold);

function looksLikeEnglishDairy(masked: string): boolean {
  // "M.I.L.K"처럼 글자 사이의 점과 공백을 없애고, 원재료를 나누는 기호는 남긴다.
  const text = fold(masked.replaceAll('[SAFE_TOKEN]', ',').replace(/[^\S\n]+|\./g, ''));
  return FOLDED_ENGLISH.some((term) => text.includes(term));
}

const EDGE = 80;

/** 두 조각의 경계에 걸친 유제품 단어가 있는지. "대두유"+"당류가공품"처럼 뒤에 다른 글자가 이어지면 우연으로 본다. */
function dairyAcross(left: string, right: string): boolean {
  // 경계 근처만 보면 되므로 잘라서 쓴다. 긴 항목이 많아도 느려지지 않는다.
  const head = compact(left.slice(-EDGE)).slice(-MAX_TERM);
  if (!head) return false;
  // 뒤 조각은 앞쪽의 공백과 기호만 없앤다. 단어 바로 뒤의 공백이나 기호가 단어의 끝을 알려 주기 때문이다.
  const tail = right.slice(0, EDGE).replace(/^[^가-힣a-z]+/, '');
  const joined = compact(tail);
  for (const term of DAIRY_TERMS) {
    for (let cut = 1; cut < term.length; cut++) {
      if (!head.endsWith(term.slice(0, cut))) continue;
      const rest = term.slice(cut);
      if (tail.startsWith(rest) && /^(?:$|[^가-힣a-z]|함유|포함)/.test(tail.slice(rest.length))) return true;
      // 네 글자 이상이면 우연히 이어질 가능성이 낮아, 뒤에 다른 글자가 붙어 있어도 의심한다("탈지분" + "유식염").
      if (term.length >= 4 && joined.startsWith(rest)) return true;
      // 뒤 조각 안에서도 글자가 벌어진 경우. 공백을 없앤 뒤 단어가 끝나야 인정한다.
      if (joined.startsWith(rest) && /^(?:$|[^가-힣a-z]|함유|포함)/.test(joined.slice(rest.length))) return true;
    }
  }
  return false;
}

/**
 * 차단 모드의 이중 안전망. 본 분석과 별개로 글자를 모두 붙여 유제품 표기를 다시 찾는다.
 * 점수에는 쓰지 않으며, 우연히 이어진 글자를 의심할 수 있지만 이 모드에서는 놓치는 것보다 안전하다.
 * texts: 안내문을 뺀 각 필드의 글, items: 원재료 배열, fields: 이어서 읽을 필드(앞 필드의 끝과 다음 필드의 처음을 잇는다)
 */
function suspectDairy(texts: readonly string[], items: readonly string[], fields: readonly string[]): boolean {
  const suspicious = (text: string) => {
    const masked = maskSafeTokens(text).replace(MILK_NEGATED, '');
    return findTerms(compact(masked), DAIRY_GROUPS).length > 0 || looksLikeEnglishDairy(masked);
  };
  if ([...new Set([...texts, ...items])].some(suspicious)) return true;
  // 배열에서 둘 이상으로 쪼개진 단어. 이어 붙인 전체가 단어와 같거나, 경계에 걸친 단어가 있으면 의심한다.
  const joins = items.some((item, i) =>
    (i + 1 < items.length && dairyAcross(item, items[i + 1]!)) ||
    (i + 2 < items.length && dairyAcross(item.slice(-EDGE) + items[i + 1]!, items[i + 2]!)) ||
    [2, 3, 4].some((n) => i + n <= items.length && DAIRY_TERMS.has(compact(items.slice(i, i + n).join('')))));
  const parts = fields.filter(hasLetters);
  return joins || parts.some((part, i) => i + 1 < parts.length && dairyAcross(part, parts[i + 1]!));
}

/** 원문 끝에서 끊긴 단어가 알레르기 칸에서 이어지는지(원문과 배열이 다를 수 있어 따로 본다) */
const rawEndsInDairy = (raw: string, allergy: string) => hasLetters(raw) && hasLetters(allergy) && dairyAcross(raw, allergy);

/** 괄호 안의 쉼표는 하위 원재료이므로 나누지 않는다. */
export function splitIngredients(text: string): string[] {
  const items: string[] = [];
  let depth = 0;
  let current = '';
  for (const char of text) {
    if ('([{'.includes(char)) depth++;
    else if (')]}'.includes(char)) depth = Math.max(0, depth - 1);
    if ((char === ',' && depth === 0) || char === '\n') {
      items.push(current);
      current = '';
      if (char === '\n') depth = 0;
    } else current += char;
  }
  return [...items, current].map((s) => s.trim()).filter(Boolean);
}

export function gradeFromTotal(total: number): Exclude<VerdictGrade, 'DAIRY_BLOCKED'> {
  if (total <= 25) return 'CLEAN';
  if (total <= 55) return 'MODERATE';
  if (total <= 79) return 'CAUTION';
  return 'HIGH_LOAD';
}

export const synergyFor = (axes: AxisScores) => (axes.dairy >= 15 && axes.sugar >= 15 ? SYNERGY_POINTS : 0);

const cap = (axis: AxisKey, score: number) => Math.max(0, Math.min(AXIS_LIMITS[axis], score));
const readGrams = (value: number | null) => (value !== null && Number.isFinite(value) && value >= 0 ? value : null);

interface Found { group: KeywordGroup; match: TriggerMatch }

// 원재료마다 키워드를 찾는다. 같은 단어는 처음 나온 위치만 남긴다(위치가 점수에 쓰인다).
function scan(ingredients: string[], groups: readonly KeywordGroup[]): Found[] {
  const found = new Map<string, Found>();
  ingredients.forEach((text, positionIndex) => {
    for (const { term, group } of findTerms(text, groups)) {
      if (found.has(term)) continue;
      found.set(term, {
        group,
        match: { term, axis: group.axis, tier: group.tier, positionIndex, explanation: group.explanation },
      });
    }
  });
  return [...found.values()];
}

// 영양성분표나 알레르기 표시에서 나왔거나 여러 원재료로 추정한 항목. 원재료 위치가 없으므로 -1이다.
const nutritionMatch = (axis: AxisKey, term: string, tier: TriggerMatch['tier'], explanation: string): TriggerMatch => ({
  term, axis, tier, positionIndex: -1, explanation,
});

// 유제품 축. 여러 개가 있어도 더하지 않고 가장 높은 등급의 기본점을 쓴다.
function scoreDairy(ingredients: string[], rawText: string, hasMilkAllergy: boolean) {
  const found = scan(ingredients, DAIRY_GROUPS);
  // 추출된 배열에서 빠진 유제품이 원문에는 남아 있을 수 있다.
  if (rawText) {
    for (const extra of scan([rawText], DAIRY_GROUPS)) {
      if (found.some((f) => f.match.term === extra.match.term)) continue;
      found.push({ ...extra, match: { ...extra.match, positionIndex: -1 } });
    }
  }
  if (found.length === 0) {
    if (!hasMilkAllergy) return { score: 0, matches: [] };
    return {
      score: 15,
      matches: [nutritionMatch('dairy', '알레르기 표시: 우유 함유', 'MEDIUM', '원재료명에 드러나지 않아도 우유 유래 성분이 들어 있다는 표시입니다.')],
    };
  }
  const base = Math.max(...found.map((f) => f.group.base));
  // 가장 높은 등급의 유제품이 앞 5개(0~4번째) 안에 있으면 함량이 많다고 보고 1.3배 한다.
  const inTopFive = found.some((f) => f.group.base === base && f.match.positionIndex >= 0 && f.match.positionIndex <= 4);
  return { score: cap('dairy', Math.round(base * (inTopFive ? 1.3 : 1))), matches: found.map((f) => f.match) };
}

// 한 묶음의 점수. 여러 개가 있어도 한 번만 세고, 앞 3개 안에 있으면 topThree를 쓴다.
function groupScore(found: Found[], id: string): number {
  const hits = found.filter((f) => f.group.id === id);
  const group = hits[0]?.group;
  if (!group) return 0;
  const top = hits.some((f) => f.match.positionIndex <= 2);
  return top && group.topThree !== undefined ? group.topThree : group.base;
}

// 당류 g의 구간 점수. 소수도 처리하도록 다음 구간의 시작값과 비교한다(4.9g은 0점).
function sugarFromGrams(grams: number): number {
  if (grams < 5) return 0;
  if (grams < 11) return 10;
  if (grams < 19) return 20;
  if (grams < 29) return 28;
  return 35;
}

// 당 축. 당류 g을 알면 그 값을 쓰고 설탕 이름은 다시 더하지 않는다. 액상과당은 항상 더한다.
function scoreSugar(ingredients: string[], sugarGrams: number | null) {
  const found = scan(ingredients, SUGAR_GROUPS);
  const matches = found.map((f) => f.match);
  const base = sugarGrams === null ? groupScore(found, 'REFINED_SUGAR') : sugarFromGrams(sugarGrams);
  if (sugarGrams !== null && base > 0) {
    matches.push(nutritionMatch('sugar', `당류 ${sugarGrams}g`, base >= 28 ? 'HIGH' : base >= 20 ? 'MEDIUM' : 'LOW', '영양성분표의 1회 제공량 당류 기준입니다.'));
  }
  return { score: cap('sugar', base + groupScore(found, 'FRUCTOSE_SYRUP')), matches };
}

// 정제 탄수화물 축. 식이섬유가 5g 이상이면 6점을 뺀다.
function scoreCarb(ingredients: string[], fiberGrams: number | null) {
  const found = scan(ingredients, CARB_GROUPS);
  const offset = fiberGrams !== null && fiberGrams >= 5 ? 6 : 0;
  return { score: cap('carb', groupScore(found, 'REFINED_CARB') - offset), matches: found.map((f) => f.match) };
}

// ── 감자칩류 추정 ──
// 감자칩의 라벨에는 보통 "튀김"이라는 말이 없다. 첫 원재료가 감자이고 앞 3개 안에 식물성 기름이 있으면 튀긴 것으로 추정한다.
// 원재료의 이름만 본다. 괄호 안(산지, 하위 원재료)과 함량 숫자는 떼어낸다.
// 이 단계의 글은 이미 가려져 있어 "대두유"가 "대[SAFE_TOKEN]"(안의 두유를 가림)이 된다. 기름을 알아보도록 되돌린다.
const headName = (item: string) => item.replaceAll('대[SAFE_TOKEN]', '대두유').replace(/^\s*원재료명?\s*:/, '').split(/[([{:\d]/, 1)[0]!.trim();
// 감자전분·감자분말·감자플레이크는 통감자가 아니므로 이름이 감자로 끝나야 한다.
const POTATO = /^(?:(?:국산|국내산|미국산|호주산|수입산) ?)?(?:생 ?)?감자$/;
// "대두유청분말"처럼 다른 단어의 일부인 것을 기름으로 보지 않도록 이름의 끝에서만 찾는다.
const FRYING_OIL = /(?:해바라기씨?|카놀라|채종|옥수수|대두|미강|현미|쌀눈|포도씨|면실|식용)유$|(?:콩|식물성) ?기름$|식물성 ?(?:유지|오일)$/;
const CHIP_POINTS = 10;
const looksLikePotatoChips = (ingredients: string[]) =>
  POTATO.test(headName(ingredients[0] ?? '')) && ingredients.slice(1, 3).some((item) => FRYING_OIL.test(headName(item)));

// ── 앞쪽 기름 표시(QA-18, 2027-01-01) ──
// 마요네즈(대두유가 첫 원재료)와 다크초콜릿(카카오버터가 두 번째)이 0점이라 화면이 "많지 않습니다"라고 했다.
// 기름에 점수를 줄지는 정하지 않았다(배점에는 출처가 없다). 그래서 점수는 그대로 두고, 기름·지방이 0점일 때만
// 앞 3개 원재료의 기름 이름을 점수 없는 표시(isFrontFat)로 남긴다. 화면은 "기름이 앞쪽에 있습니다(대두유)"처럼 사실만 말한다.
// 가리기 전의 원재료를 본다. 가린 글에서는 카카오버터가 [SAFE_TOKEN]이 된다.
export const FRONT_FAT_NOTE = '기름 원재료가 앞쪽(앞 3개 안)에 있습니다. 이 앱은 이 기름에 점수를 주지 않아 막대에는 넣지 않았습니다.';
const FRONT_FAT = new RegExp(`${FRYING_OIL.source}|(?:올리브|야자|코코넛|팜핵|참깨?|들깨?|홍화|아보카도)유$|(?:참|들)기름$|(?:카카오|코코아|시어)? ?버터$|(?:코코넛|올리브) ?오일$|^(?:라드|돈지|우지)$`);
/** 점수 없이 남긴 앞쪽 기름 표시인지. 점수의 근거인 다른 표시와 구분할 때 쓴다. */
export const isFrontFat = (m: Pick<TriggerMatch, 'axis' | 'explanation'>) => m.axis === 'fat' && m.explanation === FRONT_FAT_NOTE;
function frontFats(plain: readonly string[]): TriggerMatch[] {
  return plain.slice(0, 3).flatMap((item, positionIndex) => {
    const name = headName(item);
    return FRONT_FAT.test(name) && !/땅콩|피넛|아몬드|캐슈/.test(name) ? [{ term: name, axis: 'fat' as const, tier: 'LOW' as const, positionIndex, explanation: FRONT_FAT_NOTE }] : [];
  });
}

// 지방 축. 트랜스지방 표시, 가공유지, 튀김 기름을 더하고 20점에서 자른다.
// 팜유·튀김 표시·감자칩 추정은 같은 기름을 가리키므로 더하지 않고 하나만 센다.
function scoreFat(ingredients: string[], transFatGrams: number | null) {
  const found = scan(ingredients, FAT_GROUPS);
  const matches = found.map((f) => f.match);
  const fromNutrition = transFatGrams === null || transFatGrams === 0 ? 0 : transFatGrams >= 0.5 ? 20 : 15;
  if (fromNutrition > 0) {
    matches.push(nutritionMatch('fat', `트랜스지방 ${transFatGrams}g`, 'HIGH', '영양성분표에 트랜스지방이 표시되어 있습니다.'));
  }
  let fryingOil = Math.max(groupScore(found, 'PALM_FAT'), groupScore(found, 'FRIED'));
  if (fryingOil === 0 && looksLikePotatoChips(ingredients)) {
    fryingOil = CHIP_POINTS;
    matches.push(nutritionMatch('fat', '감자칩류로 추정', 'MEDIUM', '첫 원재료가 감자이고 앞쪽에 식물성 기름이 있어, 기름에 튀긴 감자칩류로 추정했습니다.'));
  }
  return { score: cap('fat', fromNutrition + groupScore(found, 'TRANS_FAT') + fryingOil), matches };
}

// 축별 안내. 먹지 말라는 말 대신 할 수 있는 행동을 적는다(tests/copy.test.ts가 표현을 검사한다).
const TIPS: Record<AxisKey, string> = {
  dairy: '오늘 남은 식사에서는 우유·치즈·크림이 든 메뉴를 줄이고 물을 한 컵 더 드세요.',
  sugar: '오늘 남은 간식과 음료는 당류가 적은 것으로 골라 보세요.',
  carb: '채소나 단백질을 먼저 먹고 면·빵·밥은 나중에 천천히 드세요.',
  // 2027-01-01(QA-17): 전에는 "과일이나 견과류로"였다. 견과류를 피하는 사람에게도 나와 견과류를 뺐다.
  fat: '다음 간식은 튀김 대신 과일로 골라 보세요.',
};
const GENERAL_TIPS = ['물을 충분히 마시고 채소를 한 접시 곁들이세요.', '먹은 뒤 오늘 식단에 기록해 피부 변화를 확인하세요.'];

/** 피부 타입은 안내만 바꾼다. 점수와 판정에는 쓰지 않는다. */
const SKIN_TYPE_TIPS: Record<SkinType, string> = {
  OILY_ACNE: '유분이 많은 편이라면 저녁에 순한 세안제로 한 번만 부드럽게 씻어 주세요.',
  COMBINATION: 'T존은 가볍게, 볼은 촉촉하게 나누어 보습해 주세요.',
  DRY_SENSITIVE: '건조하고 예민한 편이라면 향이 없는 보습제를 평소보다 한 번 더 발라 주세요.',
  NORMAL: '지금의 세안과 보습 습관을 그대로 이어가 주세요.',
};

function buildTips(axes: AxisScores, skinType: SkinType): string[] {
  const ranked = AXIS_KEYS.filter((a) => axes[a] > 0)
    .sort((a, b) => axes[b] / AXIS_LIMITS[b] - axes[a] / AXIS_LIMITS[a])
    .map((a) => TIPS[a]);
  return [...ranked, ...GENERAL_TIPS].slice(0, Math.max(1, Math.min(2, ranked.length))).concat(SKIN_TYPE_TIPS[skinType]);
}

// 점수 계산의 입구. 판정 근거가 없으면 InsufficientLabelDataError를 던진다.
// personalTrigger는 72시간 분석에서 찾은 개인 트리거이며 점수를 바꾸지 않는다.
export function analyzeFoodSkinLoad(
  payload: ExtractedFoodPayload,
  profile: SkinProfile,
  personalTrigger: PersonalTrigger | null = null,
): SkinLoadResult {
  // 1~2단계: 글자를 정리하고 필드마다 교차오염 안내를 떼어낸다.
  const raw = isolateCrossContamination(normalizeText(payload.rawIngredientsText));
  const listed = isolateFromIngredients(payload.ingredients.map(normalizeText).filter(Boolean));
  const allergy = isolateCrossContamination(normalizeText(payload.allergyStatement));

  // 원재료 문장에 섞인 "밀, 우유 함유"는 원재료가 아니라 알레르기 표시로 다룬다.
  const crossField = isolateCrossContamination(normalizeText(payload.crossContaminationText), 'crossField');
  const allergyLists: string[] = [maskSafeTokens(allergy.clean).replace(MILK_NEGATED, '')];
  // 3단계: 안전한 단어를 가린 뒤, 부정 표현을 지우고 함유 표시를 allergyLists로 옮긴다. 순서를 바꾸지 않는다.
  const withoutDeclarations = (text: string) =>
    maskSafeTokens(text)
      .replace(MILK_NEGATED, '')
      .replace(DECLARATION, (m) => {
        allergyLists.push(m);
        return '\n';
      });
  // 함유 표시가 교차오염 칸에 잘못 들어온 경우, 안내문을 뺀 나머지를 모두 함유 표시로 본다.
  if (/함유|포함|원재료|contains/.test(crossField.clean)) allergyLists.push(maskSafeTokens(crossField.clean).replace(MILK_NEGATED, ''));
  const rawText = withoutDeclarations(raw.clean);
  // 원재료 배열이 있으면 그것을, 없으면 원문을 나눠서 쓴다.
  const listedText = listed.kept.map(withoutDeclarations).filter(hasLetters);
  const ingredients = listedText.length > 0 ? listedText : splitIngredients(rawText).filter(hasLetters);
  const crossRemainder = withoutDeclarations(crossField.clean);

  const nutrition = {
    sugar: readGrams(payload.nutrition.sugarGrams),
    transFat: readGrams(payload.nutrition.transFatGrams),
    fiber: readGrams(payload.nutrition.fiberGrams),
  };
  const allergyText = allergyLists.join('\n');
  const hasIngredientEvidence = [...ingredients, ...allergyLists].some((t) => hasLetters(t.replace(HEADINGS, '')));
  const hasNutritionEvidence = nutrition.sugar !== null || nutrition.transFat !== null;
  // 유제품 차단 모드는 원재료나 알레르기 표시 없이 안전하다고 판단할 수 없다.
  if (!payload.isFoodLabel || (!hasIngredientEvidence && (profile.strictDairyFree || !hasNutritionEvidence))) {
    throw new InsufficientLabelDataError();
  }

  // 차단 모드의 이중 안전망. 가리기 전의 글을 넘겨야 본 분석의 실수를 따라가지 않는다.
  const dairySuspected = suspectDairy(
    [raw.clean, raw.ambiguous, allergy.clean, allergy.ambiguous, crossField.clean, ...listed.texts], listed.kept,
    [listed.kept.at(-1) ?? '', allergy.clean, crossField.clean],
  ) || rawEndsInDairy(raw.clean, allergy.clean);
  const crossText = [crossField.cross, crossRemainder, raw.cross, listed.cross, allergy.cross].join('\n');
  const crossMasked = maskSafeTokens(crossText.replace(MILK_NEGATED, ''));
  const hasCrossContaminationDairy = findTerms(crossMasked, DAIRY_GROUPS).length > 0;
  const hasMilkAllergy = MILK.test(allergyText) || findTerms(allergyText, DAIRY_GROUPS).length > 0;

  // 4단계: 축마다 따로 계산한다.
  const dairy = scoreDairy(ingredients, rawText, hasMilkAllergy);
  const sugar = scoreSugar(ingredients, nutrition.sugar);
  const carb = scoreCarb(ingredients, nutrition.fiber);
  const fat = scoreFat(ingredients, nutrition.transFat);
  // 점수 없는 앞쪽 기름 표시. 가리기 전의 원재료 순서로 본다.
  if (fat.score === 0) fat.matches.push(...frontFats((listed.kept.length > 0 ? listed.kept : splitIngredients(raw.clean)).filter((t) => hasLetters(t.replace(HEADINGS, '')))));
  const axes: AxisScores = { dairy: dairy.score, sugar: sugar.score, carb: carb.score, fat: fat.score };

  // 5단계: 합계와 등급. 안전망(dairySuspected)은 차단에만 쓰고 점수에는 넣지 않는다.
  const synergyPenalty = synergyFor(axes);
  const totalScore = Math.min(100, axes.dairy + axes.sugar + axes.carb + axes.fat + synergyPenalty);
  const blocked =
    profile.strictDairyFree && (axes.dairy > 0 || dairySuspected || (profile.strictCrossContamination && hasCrossContaminationDairy));

  return {
    totalScore,
    grade: blocked ? 'DAIRY_BLOCKED' : gradeFromTotal(totalScore),
    axes,
    synergyPenalty,
    synergyLabel: synergyPenalty > 0 ? SYNERGY_LABEL : null,
    hasCrossContaminationDairy,
    dairySuspected,
    matches: [...dairy.matches, ...sugar.matches, ...carb.matches, ...fat.matches],
    mitigationTips: buildTips(axes, profile.skinType),
    personalWarning: personalTrigger && axes[personalTrigger.axis] >= 10 ? personalTrigger.message : null,
  };
}
