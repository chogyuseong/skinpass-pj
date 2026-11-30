import {
  AXIS_KEYS, type AxisKey, type AxisScores, type ExtractedFoodPayload, type SkinLoadResult,
  type SkinProfile, type SkinType, type TriggerMatch, type VerdictGrade,
} from '../types/domain.ts';
import {
  CARB_GROUPS, DAIRY_GROUPS, DAIRY_TERMS, FAT_GROUPS, SUGAR_GROUPS, findTerms, maskSafeTokens, normalizeText, type KeywordGroup,
} from './dairyTaxonomy.ts';

export const AXIS_LIMITS: AxisScores = { dairy: 35, sugar: 35, carb: 20, fat: 20 };
export const SYNERGY_LABEL = '유제품 + 정제당 시너지 (인슐린·IGF-1 동시 자극)';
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

const loose = (word: string) => [...word].join('\\s*');
const anyOf = (...words: string[]) => `(?:${words.map(loose).join('|')})`;

const PLACE = anyOf('시설', '공장', '라인', '설비', '작업장', '공정');
const MAKE = anyOf('제조', '생산');
const FACILITY = `(?:${anyOf('같은', '동일한', '동일')}\\s*(?:${MAKE}\\s*)?${PLACE}|${MAKE}\\s*${loose('라인')}|${MAKE}\\s*${PLACE}\\s*을?\\s*${loose('공유')})`;
const FACILITY_TAIL = `(?:\\s*(?:에서|을|를|에))?(?:\\s*${anyOf('제조', '생산', '가공', '포장', '공유')})?(?:\\s*(?:하고|되고|된|한))?(?:\\s*(?:있습니다|있음|합니다|됩니다|하였습니다|되었습니다|함|됨))?`;
const MIXED = `${loose('혼입')}\\s*(?:이|될|되었을|된)?\\s*(?:수|가능성|가능|우려)\\s*(?:이|도)?\\s*(?:있습니다|있음|합니다|함)?`;
/** 교차오염 안내의 핵심 구절과 서술어. 뒤따르는 글은 원재료일 수 있어 포함하지 않는다. */
const NOTICE = new RegExp(`${FACILITY}${FACILITY_TAIL}|${MIXED}`, 'g');

const ALLERGEN_WORDS = '갑각류|글루텐|가금류|알류|계란|달걀|난류|우유|유제품|메밀|땅콩|대두|밀|고등어|게|새우|돼지고기|복숭아|토마토|아황산류|호두|닭고기|쇠고기|소고기|오징어|조개류|잣|아몬드|캐슈넛|피스타치오|견과류|참깨|키위|굴|전복|홍합|생선';
const ALLERGEN = `(?<![가-힣])(?:${ALLERGEN_WORDS})`;
// 같은 단어가 두 번 들어가면 되돌아보기 경우의 수가 지수적으로 늘어나므로 중복을 없앤다.
const ITEM_WORDS = [...new Set([...ALLERGEN_WORDS.split('|'), ...DAIRY_GROUPS.flatMap((g) => g.terms)])].sort((x, y) => y.length - x.length);
const ITEM = `(?<![가-힣a-z])(?:${ITEM_WORDS.join('|')})`;
// 반복 횟수를 제한해 긴 입력에서 정규식이 폭주하지 않게 한다.
const ITEM_LIST = `${ITEM}(?:\\s*[,·、]\\s*${ITEM}){0,30}`;
// "우유 함유 제품과 같은 시설"은 함유 표시가 아니라 교차오염 안내의 일부다.
const DECLARED = '(?:함유|포함)(?!\\s*(?:제품|상품|한|된|하는))(?:\\s*하고\\s*있(?:으며|습니다|고)|\\s*되어\\s*있(?:으며|습니다))?';
const DECLARATION = new RegExp(
  `${ITEM_LIST}\\s*(?:을|를|이|가)?\\s*${DECLARED}|알(?:레르기|러지|레르겐)[^:,\\n]{0,12}:\\s*${ITEM_LIST}`, 'g');
const SUBJECT = '(?:이|본|해당)\\s*(?:제품|상품)은';
const SUBJECT_PATTERN = new RegExp(SUBJECT);
const MILK = /우유|유제품|milk/;
const MILK_NEGATED = /(?:우유|유제품)[ \t]*(?:미함유|불포함|무첨가|없음)(?=[ \t]*(?:$|[,.)\]]))|^[ \t]*(?:milk[- ]free|no milk)[ \t]*$/gm;
// 제목만 읽힌 라벨을 판정 근거로 보지 않는다.
const HEADINGS = /원재료명?(?:\s*및\s*함량)?|알(?:레르기|러지|레르겐)\s*(?:유발)?\s*(?:물질|성분|표시|정보)?|영양\s*(?:성분|정보)|ingredients|allergens?/gi;
const hasLetters = (text: string) => /[가-힣a-z]/i.test(text);

const lastMatchEnd = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].reduce((_, m) => m.index + m[0].length, 0);

/**
 * "우유 및 땅콩을 사용한 제품과" + (같은 제조시설) 형태만 안내문으로 인정한다.
 * 이 문법에 맞지 않는 글은 원재료나 함유 표시일 수 있어 남긴다. 놓치는 것보다 과잉 경고가 안전하다.
 */
const OBJECT_ITEMS = `${ITEM}(?:\\s*(?:및|또는|와|과|·|/)\\s*${ITEM}){0,20}\\s*(?:[\\d.]+\\s*%)?\\s*(?:등)?`;
const FACILITY_OBJECT = new RegExp(
  `${OBJECT_ITEMS}(?:\\s*(?:와|과)|(?:을|를|이|가|의)?\\s*(?:(?:원료로\\s*)?(?:사용|이용|취급|함유|포함|제조|생산)?(?:한|하는|된)?)?` +
    '\\s*(?:다른\\s*)?(?:제품|식품|상품|원료|품목)(?:들)?\\s*(?:과|와))\\s*(?:함께)?\\s*$',
);
const MIXED_OBJECT = new RegExp(`${OBJECT_ITEMS}(?:이|가|의)?\\s*$`);

/** 교차오염 안내를 찾는 범위. 원재료 배열을 이어 붙인 글에서는 앞 항목을 안내문으로 삼키지 않는다. */
type Scope = 'text' | 'joinedArray' | 'crossField';
const leadingList = (word: string) => new RegExp(`^\\s*(?:${word}\\s*,\\s*)*$`);
const LEADING_LIST: Record<Scope, RegExp | null> = { text: leadingList(ALLERGEN), joinedArray: null, crossField: leadingList(ITEM) };
const SUBJECT_THEN_ALLERGENS = new RegExp(`${SUBJECT}\\s*(?:${ALLERGEN}\\s*,\\s*)*$`);

const NOTICE_WINDOW = 200;

function noticeStart(before: string, core: string, scope: Scope): number {
  const floor = Math.max(
    lastMatchEnd(before, /\n|[。;]|\.(?!\d)/g),
    lastMatchEnd(before, new RegExp(`${DECLARED}\\s*,?`, 'g')),
  );
  const segment = before.slice(floor);
  // 안내 구절은 짧다. 끝부분만 보아 긴 원재료 목록에서도 빠르게 끝난다.
  const tailStart = Math.max(0, segment.length - NOTICE_WINDOW);
  const object = (/^혼/.test(core) ? MIXED_OBJECT : FACILITY_OBJECT).exec(segment.slice(tailStart));
  if (!object) return before.length;
  const objectIndex = tailStart + object.index;
  const head = segment.slice(0, objectIndex);
  if (LEADING_LIST[scope]?.test(head)) return floor;
  const subject = SUBJECT_THEN_ALLERGENS.exec(head);
  return floor + (subject ? subject.index : objectIndex);
}

/** 2단계: 교차오염 안내만 앞뒤 경계를 정해 잘라내고 나머지 글은 남긴다. */
export function isolateCrossContamination(text: string, scope: Scope = 'text'): { clean: string; cross: string } {
  // 줄바꿈으로 나뉜 안내문은 "이 제품은"으로 시작했을 때만 이어 붙인다. 아니면 앞줄은 원재료 목록일 수 있다.
  const joined = text
    .replace(/(조개류|알류|난류|아황산류|갑각류)\s*\(([^()\n]{0,60})\)/g, (whole, name: string, inner: string) => (findTerms(inner, DAIRY_GROUPS).length > 0 ? whole : name))
    .replace(new RegExp(`${SUBJECT}[^.]*`, 'g'), (notice) => notice.replace(/([,·을를과와한은는및])\s*\n\s*/g, '$1 '));
  const cross: string[] = [];
  let clean = '';
  let cursor = 0;
  for (const m of joined.matchAll(NOTICE)) {
    const before = joined.slice(cursor, m.index);
    const start = cursor + noticeStart(before, m[0], scope);
    clean += `${joined.slice(cursor, start)}\n`;
    cursor = m.index + m[0].length;
    cross.push(joined.slice(start, cursor));
  }
  return { clean: (clean + joined.slice(cursor)).trim(), cross: cross.join('\n') };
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
      texts.push(alone.clean);
      return splitIngredients(alone.clean).filter(hasLetters);
    }
    subjectSeen ||= SUBJECT_PATTERN.test(item);
    return [item];
  });
  const joined = isolateCrossContamination(rest.join(', '), 'joinedArray');
  return { kept: joined.cross ? splitIngredients(joined.clean) : rest, cross: [...cross, joined.cross].join('\n'), texts: [...texts, joined.clean] };
}

const compact = (text: string) => text.replace(/[\s\-\u2010-\u2015]+/g, '');

/**
 * 차단 모드의 이중 안전망. 본 분석과 별개로 글자를 모두 붙여 유제품 표기를 다시 찾는다.
 * 점수에는 쓰지 않으며, 우연히 이어진 글자를 의심할 수 있지만 이 모드에서는 놓치는 것보다 안전하다.
 */
function suspectDairy(texts: readonly string[], items: readonly string[]): boolean {
  const suspicious = (text: string) => findTerms(compact(maskSafeTokens(text).replace(MILK_NEGATED, '')), DAIRY_GROUPS).length > 0;
  if (texts.some(suspicious) || items.some(suspicious)) return true;
  // 배열에서 둘 이상으로 쪼개진 단어. "현미유, 당근"이 유당으로 보이지 않도록 전체가 단어와 같을 때만 본다.
  return items.some((_, i) => [2, 3, 4].some((n) => i + n <= items.length && DAIRY_TERMS.has(compact(items.slice(i, i + n).join('')))));
}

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

const nutritionMatch = (axis: AxisKey, term: string, tier: TriggerMatch['tier'], explanation: string): TriggerMatch => ({
  term, axis, tier, positionIndex: -1, explanation,
});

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
  const inTopFive = found.some((f) => f.group.base === base && f.match.positionIndex >= 0 && f.match.positionIndex <= 4);
  return { score: cap('dairy', Math.round(base * (inTopFive ? 1.3 : 1))), matches: found.map((f) => f.match) };
}

function groupScore(found: Found[], id: string): number {
  const hits = found.filter((f) => f.group.id === id);
  const group = hits[0]?.group;
  if (!group) return 0;
  const top = hits.some((f) => f.match.positionIndex <= 2);
  return top && group.topThree !== undefined ? group.topThree : group.base;
}

function sugarFromGrams(grams: number): number {
  if (grams < 5) return 0;
  if (grams < 11) return 10;
  if (grams < 19) return 20;
  if (grams < 29) return 28;
  return 35;
}

function scoreSugar(ingredients: string[], sugarGrams: number | null) {
  const found = scan(ingredients, SUGAR_GROUPS);
  const matches = found.map((f) => f.match);
  const base = sugarGrams === null ? groupScore(found, 'REFINED_SUGAR') : sugarFromGrams(sugarGrams);
  if (sugarGrams !== null && base > 0) {
    matches.push(nutritionMatch('sugar', `당류 ${sugarGrams}g`, base >= 28 ? 'HIGH' : base >= 20 ? 'MEDIUM' : 'LOW', '영양성분표의 1회 제공량 당류 기준입니다.'));
  }
  return { score: cap('sugar', base + groupScore(found, 'FRUCTOSE_SYRUP')), matches };
}

function scoreCarb(ingredients: string[], fiberGrams: number | null) {
  const found = scan(ingredients, CARB_GROUPS);
  const offset = fiberGrams !== null && fiberGrams >= 5 ? 6 : 0;
  return { score: cap('carb', groupScore(found, 'REFINED_CARB') - offset), matches: found.map((f) => f.match) };
}

function scoreFat(ingredients: string[], transFatGrams: number | null) {
  const found = scan(ingredients, FAT_GROUPS);
  const matches = found.map((f) => f.match);
  const fromNutrition = transFatGrams === null || transFatGrams === 0 ? 0 : transFatGrams >= 0.5 ? 20 : 15;
  if (fromNutrition > 0) {
    matches.push(nutritionMatch('fat', `트랜스지방 ${transFatGrams}g`, 'HIGH', '영양성분표에 트랜스지방이 표시되어 있습니다.'));
  }
  return { score: cap('fat', fromNutrition + groupScore(found, 'TRANS_FAT') + groupScore(found, 'PALM_FAT')), matches };
}

const TIPS: Record<AxisKey, string> = {
  dairy: '오늘 남은 식사에서는 우유·치즈·크림이 든 메뉴를 줄이고 물을 한 컵 더 드세요.',
  sugar: '식후 30분 안에 10~15분 걸으면 혈당이 급하게 오르는 것을 줄일 수 있습니다.',
  carb: '채소나 단백질을 먼저 먹고 면·빵·밥은 나중에 천천히 드세요.',
  fat: '다음 간식은 튀김 대신 과일이나 견과류로 골라 보세요.',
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

export function analyzeFoodSkinLoad(
  payload: ExtractedFoodPayload,
  profile: SkinProfile,
  personalTrigger: PersonalTrigger | null = null,
): SkinLoadResult {
  const raw = isolateCrossContamination(normalizeText(payload.rawIngredientsText));
  const listed = isolateFromIngredients(payload.ingredients.map(normalizeText).filter(Boolean));
  const allergy = isolateCrossContamination(normalizeText(payload.allergyStatement));

  // 원재료 문장에 섞인 "밀, 우유 함유"는 원재료가 아니라 알레르기 표시로 다룬다.
  const crossField = isolateCrossContamination(normalizeText(payload.crossContaminationText), 'crossField');
  const allergyLists: string[] = [maskSafeTokens(allergy.clean).replace(MILK_NEGATED, '')];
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

  const dairySuspected = suspectDairy([raw.clean, allergy.clean, crossField.clean, ...listed.texts], listed.kept);
  const crossText = [crossField.cross, crossRemainder, raw.cross, listed.cross, allergy.cross].join('\n');
  const crossMasked = maskSafeTokens(crossText.replace(MILK_NEGATED, ''));
  const hasCrossContaminationDairy = findTerms(crossMasked, DAIRY_GROUPS).length > 0;
  const hasMilkAllergy = MILK.test(allergyText) || findTerms(allergyText, DAIRY_GROUPS).length > 0;

  const dairy = scoreDairy(ingredients, rawText, hasMilkAllergy);
  const sugar = scoreSugar(ingredients, nutrition.sugar);
  const carb = scoreCarb(ingredients, nutrition.fiber);
  const fat = scoreFat(ingredients, nutrition.transFat);
  const axes: AxisScores = { dairy: dairy.score, sugar: sugar.score, carb: carb.score, fat: fat.score };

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
