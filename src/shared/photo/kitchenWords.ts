/**
 * 사진 재료의 부엌 말을 포장지 채점기(shared/engine/skinLoadEngine.ts)가 아는 말로 옮긴다(2026-12-28 음식 사진 검토).
 * 채점기는 포장지 용어(소맥분, 쌀, 설탕, 튀김…)만 알아서 모델이 말하는 "밥, 라면 면, 도우, 콜라"에는 흰쌀·밀가루, 당류, 기름이 0이었다.
 * 포장지 채점기는 바꾸지 않고, mealAnalysis.ts가 채점할 때만 이 층을 쓴다. 화면의 재료 이름과 피하는 것 검사에는 원래 이름을 쓴다.
 *
 * 규칙(띄어쓰기는 무시한다)
 * - 한국어 낱말의 뜻은 끝에 오는 말이 정하므로(라면 스프는 스프, 김밥용 김은 김) 밥·면·빵 같은 바탕 말은 끝에 올 때만 본다.
 *   떡과 단맛·튀김의 말은 가운데 있어도 본다(떡볶이, 딸기잼, 후라이드 치킨).
 * - 쌀: "밥"으로 끝나는 말, 떡(떡갈비는 고기라 뺀다), 쌀국수, 누룽지, 당면. 현미·보리·잡곡·귀리·곤약·콜리플라워가 든 말은 뺀다.
 *   당면은 정제 전분이라 흰쌀·밀가루 축에 넣는다. 채점기에는 "전분"만 따로 없고 같은 묶음(REFINED_CARB)이라 점수가 같은 "쌀"로 센다.
 * - 밀가루: 면·국수·파스타·빵·도우·반죽 같은 말로 끝나는 것. 통밀·호밀·메밀·곤약·두부·해초·현미·쌀이 든 말은 뺀다.
 * - 설탕: 시럽, 꿀, 콜라, 잼, 초콜릿 같은 말이 든 것. 제로·무설탕·무가당·다이어트, 콜라겐은 뺀다.
 * - 튀김: 튀김옷, 튀긴, 돈가스, 후라이드, 치킨텐더, 너겟, 프렌치프라이가 든 것. 튀김가루·빵가루만으로는 주지 않는다(부침이나 고명일 수 있다).
 * - 한 재료가 둘 이상일 수 있다(튀김옷 → 밀가루, 튀김).
 * 확인할 테스트: tests/mealAnalysis.test.ts
 */

export type KitchenTerm = '쌀' | '밀가루' | '설탕' | '튀김';

const RICE_END = ['밥', '당면'];
const RICE_IN = ['떡', '쌀국수', '누룽지'];
const NOT_RICE = ['현미', '보리', '잡곡', '귀리', '곤약', '콜리플라워', '떡갈비'];
const FLOUR_END = [
  '면', '국수', '파스타', '스파게티', '우동', '라면', '소면', '빵', '바게트', '크루아상', '베이글', '도우', '만두피', '튀김옷', '빵가루', '부침가루',
  '튀김가루', '반죽', '시트', '토르티야', '또띠아', '쿠키', '비스킷', '와플', '팬케이크', '케이크', '도넛', '도너츠', '머핀', '스콘', '토스트', '수제비', '부침개',
  '버거번', '모닝번',
];
const NOT_FLOUR = ['통밀', '호밀', '메밀', '곤약', '두부', '해초', '현미', '쌀', '당면'];
const SUGAR_IN = ['시럽', '꿀', '탄산음료', '콜라', '사이다', '에이드', '잼', '연유', '캐러멜', '카라멜', '초콜릿', '아이스크림', '흑설탕', '흑당', '도넛', '도너츠', '마카롱', '초코'];
const NOT_SUGAR = ['제로', '무설탕', '무가당', '다이어트', '콜라겐'];
const FRIED_IN = ['튀김옷', '튀긴', '돈가스', '돈까스', '후라이드', '치킨텐더', '너겟', '프렌치프라이'];

const has = (word: string, list: readonly string[]) => list.some((t) => word.includes(t));
const endsWith = (word: string, list: readonly string[]) => list.some((t) => word.endsWith(t));

export function kitchenTerms(ingredient: string): KitchenTerm[] {
  const word = ingredient.normalize('NFKC').replace(/\s+/g, '');
  const out: KitchenTerm[] = [];
  if ((endsWith(word, RICE_END) || has(word, RICE_IN)) && !has(word, NOT_RICE)) out.push('쌀');
  // "번" 한 글자는 다른 말 끝에도 흔해서 그대로 쓰였을 때만 빵으로 본다.
  if ((word === '번' || endsWith(word, FLOUR_END)) && !has(word, NOT_FLOUR)) out.push('밀가루');
  if (has(word, SUGAR_IN) && !has(word, NOT_SUGAR)) out.push('설탕');
  if (has(word, FRIED_IN)) out.push('튀김');
  return out;
}
