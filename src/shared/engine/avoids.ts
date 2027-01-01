/**
 * 내가 피하는 것(2026-12-28 음식 사진, 설계 docs/superpowers/specs/2026-12-28-food-photo-design.md 5절).
 * 유제품 말고도 피하는 것을 고르게 하고, 사진·바코드·검색 결과의 글에서 찾으면 알린다.
 *
 * - 알레르기 확인용이 아니다. 낱말을 글에서 찾을 뿐이라 찾지 못했다고 들어 있지 않은 것은 아니다. 화면은 "없음"이라고 적지 않는다.
 * - 찾을 때는 띄어쓰기와 대소문자를 무시한다("마요 네즈"도 마요네즈).
 * - 낱말 목록에는 출처가 없다. 흔히 쓰는 이름을 모았다. 낱말을 더할 때는 다른 음식 이름에 잘못 걸리지 않는지 본다
 *   (예: "게"만 넣으면 "게살"이 아닌 말에도 걸려 "꽃게, 대게, 게살, 크랩"으로 적었다. "굴"도 같은 이유로 "굴소스, 생굴").
 * - 띄어쓰기를 없애고 찾으므로 다른 낱말에 걸리는 것은 except에 적어 먼저 가린다("채소주스"의 소주, "콜라겐"의 콜라).
 * - 글마다 따로 접는다. 이어 붙이면 앞 재료의 끝과 다음 재료의 처음이 다른 말이 된다("참깨소" + "주정").
 * - 알레르기 표시에 쓰는 한두 글자 이름(게, 굴, 잣, 알류, 난류, 전복, 오징어)은 names에 적고, 부분 글자가 아니라
 *   쉼표·괄호·쌍점으로 나눈 한 칸이 그 이름과 같을 때만 찾는다("밀, 게, 대두 함유"의 게). 칸 끝의 "함유", "포함", 함량(%)과
 *   "~를 사용한 제품과 같은 시설…", "~ 혼입 가능"은 떼고 비교한다. "게르마늄", "굴비", "오징어채"에는 걸리지 않는다(QA-17, 2027-01-01).
 *   찾은 다른 낱말 안에 이미 있는 이름은 되풀이하지 않는다("게맛살"을 찾았으면 "게"는 적지 않는다).
 * 확인할 테스트: tests/avoids.test.ts
 */

export type AvoidId = 'choco' | 'nuts' | 'egg' | 'shellfish' | 'spicy' | 'alcohol' | 'caffeine';

export interface Avoids {
  presets: AvoidId[];
  /** 직접 쓴 낱말. 그 낱말이 이름표다. */
  words: string[];
}

export const AVOID_PRESETS: readonly { id: AvoidId; label: string; terms: readonly string[]; names?: readonly string[]; except?: readonly string[] }[] = [
  { id: 'choco', label: '초콜릿·카카오', terms: ['초콜릿', '초코', '카카오', '코코아'] },
  { id: 'nuts', label: '견과류·땅콩', terms: ['땅콩', '피넛', '아몬드', '호두', '캐슈', '피스타치오', '헤이즐넛', '마카다미아', '피칸', '견과'], names: ['잣'] },
  { id: 'egg', label: '달걀', terms: ['달걀', '계란', '난백', '난황', '전란', '마요네즈'], names: ['알류', '난류'] },
  { id: 'shellfish', label: '새우·게·조개', terms: ['새우', '꽃게', '대게', '게살', '게맛살', '게추출물', '게엑기스', '게분말', '크랩', '조개', '홍합', '바지락', '굴소스', '생굴', '가리비'], names: ['게', '굴', '전복', '오징어'] },
  { id: 'spicy', label: '매운 양념', terms: ['고춧가루', '고추장', '청양고추', '캡사이신', '불닭', '마라소스', '스리라차'] },
  { id: 'alcohol', label: '술', terms: ['맥주', '소주', '와인', '막걸리', '위스키', '럼주', '청주', '맛술'], except: ['소주스'] },
  { id: 'caffeine', label: '카페인', terms: ['커피', '카페인', '에스프레소', '녹차', '홍차', '말차', '콜라'], except: ['콜라겐', '무카페인'] },
];

export const MAX_AVOID_WORDS = 10;
export const MAX_AVOID_WORD_LENGTH = 10;
export const NO_AVOIDS: Avoids = { presets: [], words: [] };

const fold = (text: string) => text.normalize('NFKC').replace(/\s+/g, '').toLowerCase();

// 한 칸의 끝에 붙는 말: 함량, 조사와 "함유/포함", "~를 사용한 제품과 같은 시설에서 제조", "~ 혼입 가능". 띄어쓰기를 없앤 뒤에 뗀다.
const CELL_TAIL = /(?:[\d.]+%?)?(?:(?:을|를|이|가|와|과)?(?:함유|포함|사용|혼입).*)?$/;
/** 쉼표, 괄호, 쌍점, 가운뎃점으로 나눈 칸들. 칸마다 접고 끝의 말을 뗀다. */
const cellsOf = (text: string) => new Set(text.normalize('NFKC').split(/[,()[\]{}:;·、/\n]/).map((c) => fold(c).replace(CELL_TAIL, '')).filter(Boolean));

/** 글(texts)에서 고른 것을 찾는다. 이름표는 고른 순서(프리셋 → 직접 쓴 낱말)이고, 찾은 것만 돌려준다. */
export function findAvoids(texts: readonly string[], avoids: Avoids): { label: string; terms: string[] }[] {
  const haystack = texts.map(fold).join('\n');
  const cells = new Set(texts.flatMap((t) => [...cellsOf(t)]));
  const found: { label: string; terms: string[] }[] = [];
  for (const preset of AVOID_PRESETS) {
    if (!avoids.presets.includes(preset.id)) continue;
    const text = (preset.except ?? []).reduce((h, e) => h.replaceAll(e, ' '), haystack);
    const terms = preset.terms.filter((t) => text.includes(fold(t)));
    terms.push(...(preset.names ?? []).filter((n) => cells.has(n) && !terms.some((t) => t.includes(n))));
    if (terms.length > 0) found.push({ label: preset.label, terms });
  }
  for (const word of avoids.words) {
    const key = fold(word);
    if (key && haystack.includes(key)) found.push({ label: word, terms: [word] });
  }
  return found;
}

const PRESET_IDS = new Set<unknown>(AVOID_PRESETS.map((p) => p.id));

/**
 * 저장값, 백업, 입력을 같은 규칙으로 다듬는다: 모르는 id와 중복을 빼고, 낱말은 앞뒤 공백을 지운 뒤 빈 것, MAX_AVOID_WORD_LENGTH자를 넘는 것,
 * 띄어쓰기·대소문자만 다른 중복을 뺀다. 낱말은 앞에서부터 MAX_AVOID_WORDS개까지. 모양이 틀리면 고르지 않은 것으로 본다.
 * 긴 낱말은 자르지 않고 뺀다. 잘린 낱말이 다른 음식에 잘못 걸릴 수 있다.
 */
export function tidyAvoids(value: unknown): Avoids {
  if (typeof value !== 'object' || value === null) return { presets: [], words: [] };
  const { presets, words } = value as { presets?: unknown; words?: unknown };
  const ids = Array.isArray(presets) ? [...new Set(presets.filter((p): p is AvoidId => PRESET_IDS.has(p)))] : [];
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const w of Array.isArray(words) ? words : []) {
    if (typeof w !== 'string') continue;
    const word = w.trim();
    const key = fold(word);
    if (!key || word.length > MAX_AVOID_WORD_LENGTH || seen.has(key)) continue;
    seen.add(key);
    kept.push(word);
  }
  return { presets: ids, words: kept.slice(0, MAX_AVOID_WORDS) };
}
