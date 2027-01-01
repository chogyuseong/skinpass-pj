/**
 * 원재료 사전과 글자 처리. 유제품을 찾는 정확도가 이 파일에서 결정된다.
 *
 * 처리 순서(skinLoadEngine.ts가 부른다)
 *   normalizeText   글자를 정리하고 OCR이 벌려 놓은 단어를 붙인다
 *   maskSafeTokens  코코넛밀크처럼 유제품이 아닌 단어를 가린다
 *   findTerms       한 축의 키워드를 찾는다
 *
 * 단어를 더하는 방법
 * - 유제품·당·탄수화물·지방: 아래 *_GROUPS의 terms에 넣는다. 영어는 소문자로 적는다.
 * - 유제품으로 잘못 잡히는 단어: 모든 축에서 안전하면 SAFE_TOKENS, 한 축에서만 문제면 AXIS_SAFE_TOKENS에 넣는다.
 * - SAFE_TOKENS는 우유를 놓치게 만들 수 있는 목록이다. 넣기 전에 "쉼표가 빠지면 다른 뜻이 되는가"를 확인한다.
 *   예: "아몬드 버터"는 아몬드와 버터일 수 있다.
 *
 * 고친 뒤에는 npx vitest run tests/labelSafety.test.ts로 미탐, 오탐, 처리 시간을 함께 확인한다.
 */

import type { AxisKey, TriggerMatch } from '../types/domain.ts';

type Tier = TriggerMatch['tier'];

export interface KeywordGroup {
  id: string;
  axis: AxisKey;
  tier: Tier;
  base: number;
  /** 상위 3개 원재료에 있을 때의 점수 */
  topThree?: number;
  terms: readonly string[];
  explanation: string;
}

// ── 축별 사전 ──
// 유제품: base가 클수록 유단백이 많은 원료다. 한 단어는 한 묶음에만 넣는다.
export const DAIRY_GROUPS: readonly KeywordGroup[] = [
  {
    id: 'HIGH_DAIRY', axis: 'dairy', tier: 'HIGH', base: 22,
    terms: ['우유', '원유', '탈지분유', '전지분유', '혼합분유', '유청분말', '유당', '락토스', '생크림', '유크림', '가공유크림', '연유', '버터밀크', '발효유', '분유', '크림분말', '유청', '탈지유', '전지유', '탈지농축유', '유고형분', '휘핑크림', '사워크림', '요구르트', '요거트', '케피어', '밀크', '산양유', '유제품', '유가공품', '저지방유', '무지방유', '유장', '락토오스', '초유', '요쿠르트', '요구루트', '야쿠르트', '케피르', '유성분', '유음료', '가공유', '살균유', '멸균유', '농축유', '유분말', '유칼슘', '젖당', '양젖', '커드', '조제유', '커스터드', '시유', '라떼', '판나코타', '크렘프레슈', 'curd', 'custard', 'latte', 'dairy', 'kefir', 'cream', 'yogurt', 'yoghurt', 'milk', 'whey', 'lactose'],
    explanation: '우유 또는 우유로 만든 원료입니다.',
  },
  {
    id: 'DAIRY_PROTEIN', axis: 'dairy', tier: 'MEDIUM', base: 18,
    terms: ['카제인나트륨', '카제인', '산카제인', '유청단백', '농축유청단백', '분리유청단백', 'wpc', 'wpi', '락토알부민', '락토글로불린', '우유단백', '유단백', '카세인', '락토페린', '카제이네이트', '카세이네이트', '락트알부민', '까제인', 'mpc', 'wph', 'lactalbumin', 'lactoferrin', 'lactoglobulin', 'casein'],
    explanation: '우유에서 분리한 단백질로, 우유라는 말이 없어도 유제품입니다.',
  },
  {
    id: 'TRACE_DAIRY', axis: 'dairy', tier: 'LOW', base: 10,
    terms: ['버터', '무염버터', '가공버터', '버터오일', '기버터', '치즈', '치즈분말', '체다치즈', '체다', '파마산', '모짜렐라', '유지방', '모차렐라', '고다', '리코타', '크림', '마스카포네', '고르곤졸라', '까망베르', '카망베르', '파르메산', '모짤렐라', '페타', '에멘탈', '그라나파다노', '페코리노', '커티지', '할루미', '부라타', '그뤼에르', '에담', '콜비', '프로볼로네', '파니르', '쿼크', '스키르', 'quark', 'paneer', 'skyr', 'provolone', 'halloumi', 'burrata', 'gruyere', 'edam', 'feta', 'mascarpone', 'ricotta', 'gouda', 'brie', 'mozzarella', 'parmesan', 'cheddar', 'ghee', 'butter', 'cheese'],
    explanation: '우유 지방을 농축한 원료로, 소량의 유단백이 남아 있을 수 있습니다.',
  },
];

// 당: 액상당은 당류 g을 알아도 더하고, 정제당은 당류 g을 모를 때만 쓴다.
export const SUGAR_GROUPS: readonly KeywordGroup[] = [
  {
    id: 'FRUCTOSE_SYRUP', axis: 'sugar', tier: 'HIGH', base: 14,
    terms: ['액상과당', '고과당옥수수시럽', '과당포도당액당'],
    explanation: '액체 형태로 넣는 당입니다.',
  },
  {
    id: 'REFINED_SUGAR', axis: 'sugar', tier: 'MEDIUM', base: 10, topThree: 15,
    terms: ['백설탕', '설탕', '정백당', '물엿', '올리고당시럽', '카라멜시럽', '연유시럽'],
    explanation: '정제해 만든 당입니다.',
  },
];

// 정제 탄수화물: topThree는 앞 3개 원재료에 있을 때의 점수다.
// '쌀'은 쌀과자·쌀국수도 함께 찾는다(쌀로 만든 것이 맞다). 쌀식초·쌀겨·현미쌀·검은쌀처럼 흰쌀이 아닌 말은 아래 AXIS_SAFE_TOKENS.carb에서 막는다.
export const CARB_GROUPS: readonly KeywordGroup[] = [
  {
    id: 'REFINED_CARB', axis: 'carb', tier: 'MEDIUM', base: 14, topThree: 20,
    terms: ['소맥분', '밀가루', '강력분', '박력분', '중력분', '쌀', '백미', '멥쌀', '맵쌀', '찹쌀', '쌀가루', '멥쌀가루', '찹쌀가루', '말토덱스트린', '덱스트린', '변성전분', '옥수수전분', '타피오카전분', '포도당'],
    explanation: '정제한 곡물이나 전분에서 온 탄수화물입니다.',
  },
];

// 지방: TRANS_FAT은 나머지와 더해진다. PALM_FAT과 FRIED는 같은 튀김 기름을 두 번 세지 않도록 높은 쪽 하나만 쓴다(skinLoadEngine.ts의 scoreFat).
export const FAT_GROUPS: readonly KeywordGroup[] = [
  {
    id: 'TRANS_FAT', axis: 'fat', tier: 'HIGH', base: 15,
    terms: ['쇼트닝', '마가린', '경화유', '부분경화유', '가공유지'],
    explanation: '가공 과정에서 트랜스지방이 생길 수 있는 지방 원료입니다.',
  },
  {
    id: 'PALM_FAT', axis: 'fat', tier: 'MEDIUM', base: 10,
    terms: ['팜유', '팜올레인유', '식물성크림'],
    explanation: '포화지방이 많은 기름 원료입니다.',
  },
  {
    // '유탕'만 넣지 않는다. "우유탕종"(빵 반죽)에도 들어 있는 글자다.
    id: 'FRIED', axis: 'fat', tier: 'MEDIUM', base: 10,
    terms: ['유탕면', '유탕처리', '유탕 처리', '튀김', '튀긴'],
    explanation: '기름에 튀긴 식품이라는 표시입니다.',
  },
];

/** 유제품·지방 키워드를 포함하지만 해당 원료가 아닌 단어 */
export const SAFE_TOKENS: readonly string[] = [
  '코코넛밀크', '코코넛크림', '코코넛오일', '카카오버터', '코코아버터', '시어버터', '땅콩버터', '피넛버터',
  '아몬드버터', '아몬드밀크', '아몬드브리즈', '오트밀크', '귀리우유', '두유', '콩유', '젖산', '젖산칼슘',
  '젖산나트륨', '스테아로일젖산나트륨', '유산균',
  '코코넛크림분말', '두유크림', '두유단백', '두유음료', '두유분말', 'bean curd', 'edamame', '밀크씨슬', '소이밀크', '라이스밀크', '캐슈밀크', '캐슈버터',
  'coconut cream', 'coconut milk', 'almond milk', 'oat milk', 'soy milk', 'cocoa butter', 'shea butter', 'peanut butter', 'almond butter', 'butternut',
];

/** 특정 축에서만 부분 문자열 오탐을 막는 단어 (예: 통밀가루 안의 밀가루) */
export const AXIS_SAFE_TOKENS: Record<AxisKey, readonly string[]> = {
  // '천연유청'은 유청으로 따로 잡히므로 천연유를 막아도 놓치지 않는다.
  dairy: ['식물성크림', '식물성크림분말', '천연유', '자연유', '가공유지', '팜유지방산', '유지방산에스테르', '유지방산글리세'],
  sugar: ['무설탕'],
  carb: ['과당포도당액당', '난소화성말토덱스트린', '난소화성덱스트린', '통밀가루', '호밀가루', '메밀가루',
    // 도정하지 않았거나 쌀이 아닌 곡물
    '현미쌀', '현미쌀가루', '현미멥쌀', '현미멥쌀가루', '현미찹쌀', '현미찹쌀가루', '찹쌀현미', '보리쌀', '보리쌀가루', '쌀보리', '쌀귀리', '좁쌀', '수수쌀', '기장쌀',
    // 색이 있는 쌀(흑미·적미). 흰쌀이 아니다. 베지밀 검은콩 두유의 "검은쌀농축액"이 흰쌀로 잡혔다(QA-19, 2027-01-01).
    // 가루는 따로 적는다. "검은쌀가루"에서 검은쌀만 막으면 뒤의 "쌀가루"가 남는다(현미쌀가루와 같은 이유).
    '검은쌀', '검은쌀가루', '검정쌀', '검정쌀가루', '흑미쌀', '흑미쌀가루', '붉은쌀', '붉은쌀가루', '적미쌀', '검은찹쌀', '검정찹쌀', '흑찹쌀',
    // 쌀에서 나왔지만 탄수화물 원료가 아닌 것
    '쌀겨', '쌀눈', '쌀배아', '쌀단백', '쌀기름', '쌀식초'],
  // 튀기는 데 쓰는 재료나 맛을 뜻할 뿐, 튀긴 식품이라는 표시가 아닌 말
  fat: ['튀김가루', '튀김믹스', '튀김용', '튀김맛', '튀김향', '비유탕면', '비유탕처리', '비유탕 처리', '유탕처리하지'],
};

export const ALL_GROUPS: readonly KeywordGroup[] = [...DAIRY_GROUPS, ...SUGAR_GROUPS, ...CARB_GROUPS, ...FAT_GROUPS];

// 벌어진 글자를 붙이지 않는 단어. "우 유 탕면"에서 유탕면을 먼저 붙이면 "우 유탕면"이 되어 우유를 놓친다.
// '유'로 시작하는 단어를 유제품이 아닌 축에 넣을 때는 여기에도 더한다.
const NOT_JOINED = /유탕/;
// 긴 단어부터 처리해야 "탈지분유"가 "분유"보다 먼저 맞는다.
const byLength = (a: string, b: string) => b.length - a.length;
const HANGUL_TOKENS = [
  ...new Set([...ALL_GROUPS.flatMap((g) => g.terms), ...SAFE_TOKENS, ...Object.values(AXIS_SAFE_TOKENS).flat()]),
].filter((t) => /^[가-힣]{2,}$/.test(t) && !NOT_JOINED.test(t)).sort(byLength);

// 점수에 쓰이는 모든 단어(안전한 단어는 빼고)
const RISKY_TERMS = new Set(ALL_GROUPS.flatMap((g) => g.terms));

// ── OCR이 벌려 놓은 단어 붙이기 ──
// 단어 뒤에 올 수 있는 것: 한글이 아닌 글자, 또는 조사나 함유/포함
const AFTER_WORD = '(?![가-힣])|(?=(?:을|를|이|가|은|는|와|과|의|및|함유|포함))';
// 두 글자 단어는 "강원 유자"가 "강원유자"로 붙어 원유로 오인되지 않도록 뒤 경계를 요구한다.
// 유제품은 "저지방우 유"처럼 앞말이 붙을 수 있어 앞 경계를 요구하지 않는다.
// 줄바꿈은 위험 키워드만 이어 붙인다. "땅콩\n버터"를 땅콩버터로 합치면 버터를 놓친다.
// "밀, 귀리 우유 함유", "아몬드 버터"는 쉼표가 빠진 별개의 원재료일 수 있어 견과·곡물 단어는 붙이지 않는다.
export const DAIRY_TERMS = new Set(DAIRY_GROUPS.flatMap((g) => g.terms));
const AMBIGUOUS_WHEN_SPACED = /^(?:귀리|오트|아몬드|땅콩|피넛|캐슈|라이스|소이|두유|유지방산)/;
const SPACED_PATTERNS = HANGUL_TOKENS.filter((token) => RISKY_TERMS.has(token) || !AMBIGUOUS_WHEN_SPACED.test(token)).map((token) => {
  const spaced = [...token].join(RISKY_TERMS.has(token) ? '\\s*' : '[ \\t]*');
  const before = DAIRY_TERMS.has(token) ? '' : '(?<![가-힣])';
  return { token, pattern: new RegExp(token.length <= 2 ? `${before}${spaced}(?:${AFTER_WORD})` : spaced, 'g') };
});
// 영어 유제품 단어("mil k"). 앞뒤에 다른 영문자가 붙어 있으면 건드리지 않는다.
const SPACED_ENGLISH = [...DAIRY_TERMS].filter((t) => /^[a-z]{4,}$/.test(t))
  .map((token) => ({ token, pattern: new RegExp(`(?<![a-z])${[...token].join(' ?')}(?![a-z])`, 'g') }));

/** 1단계: 공백을 정리하고 OCR이 벌려 놓은 원재료 단어를 붙인다. */
export function normalizeText(text: string): string {
  // 순서: 호환 문자 통일(전각 등), 줄바꿈 통일, 보이지 않는 글자 제거, 줄 끝 하이픈 잇기, 공백 정리, 소문자
  let out = text.normalize('NFKC').replace(/\r\n?/g, '\n').replace(/\p{Cf}|\p{Default_Ignorable_Code_Point}|[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/gu, '').replace(/[-\u2010-\u2015][^\S\n]*\n\s*/g, '').replace(/[^\S\n]+/g, ' ').replace(/ ?\n\s*/g, '\n').trim().toLowerCase();
  for (const { token, pattern } of SPACED_ENGLISH) out = out.replace(pattern, token);
  for (const { token, pattern } of SPACED_PATTERNS) out = out.replace(pattern, token);
  return out;
}

interface Span { start: number; end: number; term: string }

// text에서 terms가 나오는 모든 위치. 겹치는 것도 모두 찾는다.
function findSpans(text: string, terms: readonly string[]): Span[] {
  const spans: Span[] = [];
  for (const term of terms) {
    for (let i = text.indexOf(term); i !== -1; i = text.indexOf(term, i + 1)) {
      spans.push({ start: i, end: i + term.length, term });
    }
  }
  return spans;
}

// outer가 inner를 완전히 덮는지
const contains = (outer: Span, inner: Span) => outer.start <= inner.start && outer.end >= inner.end;

// 겹침을 확인할 때 되돌아볼 최대 단어 길이. 이보다 긴 단어를 사전에 넣으면 이 값도 늘린다.
export const MAX_TERM = 20;
const DAIRY_FAT_TERMS = [...DAIRY_GROUPS, ...FAT_GROUPS].flatMap((g) => g.terms);

// 아몬드밀크초콜릿은 "아몬드 + 밀크초콜릿"일 수 있으므로 가리지 않는다.
const DAIRY_LOOKING = /(?:밀크|버터|우유|milk|butter)$/;
const COMPOUND = /^\s*(?:초콜|초코|쿠키|캔디|캐러멜|카라멜|파우더|분말|choco|cookie|candy|powder)/;

/**
 * 3단계: 화이트리스트 단어를 [SAFE_TOKEN]으로 바꾼다.
 * 위험 키워드와 일부만 겹치면 가리지 않는다. "대두유청분말"에서 두유를 지우면 유청분말을 놓치기 때문이다.
 */
export function maskSafeTokens(text: string): string {
  const riskyByStart = new Map<number, Span[]>();
  for (const span of findSpans(text, DAIRY_FAT_TERMS)) riskyByStart.set(span.start, [...(riskyByStart.get(span.start) ?? []), span]);
  // 안전한 단어가 위험한 단어와 일부만 겹치는지. 겹치면 가리지 않는다.
  const partlyOverlapsRisky = (safe: Span) => {
    for (let i = safe.start - MAX_TERM; i < safe.end; i++) {
      if (riskyByStart.get(i)?.some((r) => r.end > safe.start && !contains(safe, r))) return true;
    }
    return false;
  };
  const safe = findSpans(text, SAFE_TOKENS)
    // 영어는 쉼표가 빠지면 "soy milk"가 soy와 milk인지 알 수 없어, 앞뒤가 구분 기호일 때만 안전한 단어로 본다.
    .filter((s) => !s.term.includes(' ') || (/(?:^|[,;:([{/\n·])\s*$/.test(text.slice(Math.max(0, s.start - 3), s.start)) && /^\s*(?:$|[,;:)\]}/\n·.(\d])/.test(text.slice(s.end, s.end + 3))))
    // "대두유단백"은 두유단백이 아니라 대두 + 유단백일 수 있다.
    .filter((s) => !(s.term.startsWith('두유') && s.term.length > 2 && /[가-힣]/.test(text[s.start - 1] ?? '')))
    .filter((s) => !(DAIRY_LOOKING.test(s.term) && COMPOUND.test(text.slice(s.end, s.end + 20))))
    .filter((s) => !partlyOverlapsRisky(s))
    .sort((a, b) => a.start - b.start || b.end - a.end);
  // 앞에서부터 가장 긴 안전한 단어를 [SAFE_TOKEN]으로 바꾼다.
  let out = '';
  let cursor = 0;
  for (const span of safe) {
    if (span.start < cursor) continue;
    out += `${text.slice(cursor, span.start)}[SAFE_TOKEN]`;
    cursor = span.end;
  }
  return out + text.slice(cursor);
}

// "동식물성크림", "동물성·식물성크림", "비식물성크림"에는 우유 크림이 들어 있을 수 있으므로 식물성크림으로 보지 않는다.
const isAnimalToo = (text: string, span: Span) => span.term.startsWith('식물성') && /(?:동|비|동물성)[\s·ㆍ・,/&]*$/.test(text.slice(Math.max(0, span.start - 8), span.start));

/** 한 축의 키워드를 찾되, 더 긴 단어에 포함된 짧은 단어는 제외한다. */
export function findTerms(text: string, groups: readonly KeywordGroup[]): { term: string; group: KeywordGroup }[] {
  const axis = groups[0]?.axis;
  if (!axis) return [];
  // 시작 순, 긴 것 먼저 훑으면 앞선 구간의 끝만 보고 포함 여부를 알 수 있다.
  const spans = [
    ...findSpans(text, AXIS_SAFE_TOKENS[axis]).filter((s) => !isAnimalToo(text, s)).map((s) => ({ ...s, blocker: true })),
    ...findSpans(text, groups.flatMap((g) => g.terms)).map((s) => ({ ...s, blocker: false })),
  ].sort((a, b) => a.start - b.start || b.end - a.end || Number(b.blocker) - Number(a.blocker));
  // reach는 지금까지 본 구간의 가장 먼 끝. 그 안에 들어오는 짧은 단어("탈지분유" 속 "분유")는 버린다.
  const kept: Span[] = [];
  let reach = -1;
  for (const span of spans) {
    if (!span.blocker && span.end > reach) kept.push(span);
    reach = Math.max(reach, span.end);
  }
  return [...new Set(kept.map((s) => s.term))].map((term) => ({
    term,
    group: groups.find((g) => g.terms.includes(term))!,
  }));
}
