/**
 * 제품·음식 "유형 예시". 특정 상품이나 식당이 아니라 그 종류의 흔한 구성을 보여 준다(2026-12-23 추가).
 *
 * 지킬 것(tests/seedData.test.ts가 검사한다)
 * - 바코드를 넣지 않는다. 브랜드 자리는 TYPE_EXAMPLE_BRAND이고, 실제 브랜드나 상표 이름을 쓰지 않는다.
 * - 당류·트랜스지방·탄수화물·식이섬유 g은 지어내지 않고 비워 둔다. 엔진이 원재료 이름으로 채점한다.
 * - 원재료는 그 종류의 흔한 구성을 많이 든 순서로 적는다. 점수를 맞추려고 없는 원재료를 적지 않는다.
 * - 그 종류에 우유가 흔히 들어가면 원재료나 알레르기 표시에 적는다(모르면 적는 쪽).
 * - cleanAlternativeIds는 우유로 차단되는 항목에만, CLEAN 항목의 ID로 넣는다.
 *
 * 일부러 넣지 않은 종류: 사탕·젤리·꿀·잼·과일청·과즙 100% 주스·콘플레이크·건조 파스타·토마토 파스타·유청 단백질 음료.
 * 영양성분 g이 없으면 엔진이 이 종류를 "부담 낮음"으로 읽는다. 원재료 사전에 없는 당·곡물 표기(벌꿀, 기타과당, 듀럼밀 세몰리나,
 * 옥수수 등)이거나, 당만으로 된 식품이라 원재료 점수의 상한(당 15~29)에 걸리거나, 유단백(유청단백)만으로는 유제품 점수가 23에 그치기 때문이다.
 * 실제 상품의 영양성분이 들어오면 그때 넣는다.
 */

import type { Product } from '../types/domain.ts';
import { COOKED_EXAMPLE, FRESH_EXAMPLE, TYPE_EXAMPLE, TYPE_EXAMPLE_BRAND, product, type Seed } from './seedHelpers.ts';

const ADDED = '2026-12-23';

type TypeSeed = Omit<Seed, 'brand'> & Partial<Product>;
/** 분류를 정해 두는 묶음(조리 음식, 과일)은 category를 생략할 수 있다. */
type DefaultedSeed = Omit<TypeSeed, 'category'> & Partial<Product>;
/** 포장 식품 */
const packaged = (seed: TypeSeed): Product => product({ brand: TYPE_EXAMPLE_BRAND, sourceNote: TYPE_EXAMPLE, updatedAt: ADDED, ...seed });
/** 식당에서 먹는 조리 음식 */
const cooked = (seed: DefaultedSeed): Product => product({ brand: TYPE_EXAMPLE_BRAND, sourceNote: COOKED_EXAMPLE, updatedAt: ADDED, category: 'dish', ...seed });
/** 가공하지 않은 과일 */
const fresh = (seed: DefaultedSeed): Product => product({ brand: TYPE_EXAMPLE_BRAND, sourceNote: FRESH_EXAMPLE, updatedAt: ADDED, category: 'fruit', ...seed });

// 우유로 차단되는 항목의 대체품. 모두 알려진 표기에 우유가 없고 CLEAN인 항목이다(테스트가 확인한다).
const ALT = {
  noodle: ['p-tofu-noodle', 'p-baked-egg'],
  snack: ['p-almond', 'p-type-seasoned-laver'],
  sweet: ['p-dark-choco', 'p-almond'],
  milk: ['p-type-almond-breeze', 'p-maeil-soy'],
  coffee: ['p-americano', 'p-type-cold-brew'],
  bread: ['p-baked-egg', 'p-type-banana'],
  meat: ['p-chicken-sausage', 'p-type-smoked-chicken'],
  dish: ['p-type-green-salad', 'p-type-grilled-mackerel'],
};

export const TYPE_EXAMPLE_PRODUCTS: readonly Product[] = [
  // ── 라면·면 ──
  packaged({ id: 'p-type-spicy-ramen', name: '매운맛 봉지라면', category: 'ramen', rawIngredients: '유탕면(소맥분, 팜유, 감자전분, 정제소금), 분말스프(정제소금, 고춧가루, 설탕, 간장분말, 마늘분말, 쇠고기추출물분말)', allergyStatement: '밀, 대두, 우유, 쇠고기 함유', cleanAlternativeIds: ALT.noodle }),
  packaged({ id: 'p-type-cup-ramen', name: '컵라면 매운맛', category: 'ramen', rawIngredients: '유탕면(소맥분, 팜유, 감자전분, 정제소금), 분말스프(정제소금, 고춧가루, 설탕, 간장분말, 건조파, 쇠고기추출물분말)', allergyStatement: '밀, 대두, 우유, 쇠고기 함유', cleanAlternativeIds: ALT.noodle }),
  packaged({ id: 'p-type-jjajang-ramen', name: '짜장 봉지라면', category: 'ramen', rawIngredients: '유탕면(소맥분, 팜유, 감자전분, 정제소금), 짜장분말(춘장, 설탕, 팜유, 양파, 카라멜색소)', allergyStatement: '밀, 대두, 우유, 돼지고기 함유', cleanAlternativeIds: ALT.noodle }),
  packaged({ id: 'p-type-bibim-ramen', name: '비빔 봉지면', category: 'ramen', rawIngredients: '유탕면(소맥분, 팜유, 감자전분, 정제소금), 액상스프(고추장, 설탕, 물엿, 사과농축액, 양조식초, 참기름)', allergyStatement: '밀, 대두, 우유, 쇠고기, 토마토 함유', cleanAlternativeIds: ALT.noodle }),
  packaged({ id: 'p-type-cheese-ramen', name: '치즈 봉지라면', category: 'ramen', rawIngredients: '유탕면(소맥분, 팜유, 감자전분, 정제소금), 분말스프(정제소금, 고춧가루, 설탕), 치즈분말(체다치즈, 유청분말, 탈지분유)', allergyStatement: '밀, 대두, 우유 함유', cleanAlternativeIds: ALT.noodle }),
  packaged({ id: 'p-type-somen', name: '소면(건면)', category: 'noodle', rawIngredients: '소맥분, 정제소금, 정제수', allergyStatement: '밀 함유' }),
  packaged({ id: 'p-type-rice-noodle-cup', name: '쌀국수 컵면', category: 'noodle', rawIngredients: '쌀국수면(쌀, 타피오카전분, 정제소금), 분말스프(정제소금, 설탕, 쇠고기추출물분말, 마늘분말)', allergyStatement: '밀, 대두, 쇠고기 함유' }),
  packaged({ id: 'p-type-naengmyeon-kit', name: '물냉면 2인분(냉장)', category: 'noodle', rawIngredients: '냉면(소맥분, 메밀가루, 감자전분, 정제소금), 육수(정제수, 쇠고기육수, 설탕, 양조식초, 정제소금)', allergyStatement: '밀, 메밀, 대두, 쇠고기 함유' }),

  // ── 과자 ──
  packaged({ id: 'p-type-potato-chips', name: '감자칩 소금맛', category: 'snack', rawIngredients: '감자, 해바라기유, 정제소금', allergyStatement: '' }),
  packaged({ id: 'p-type-sour-cream-chips', name: '사워크림 어니언 감자칩', category: 'snack', rawIngredients: '감자, 팜올레인유, 사워크림어니언시즈닝(유당, 설탕, 양파분말, 사워크림분말, 탈지분유, 정제소금)', allergyStatement: '우유, 대두, 밀 함유', cleanAlternativeIds: ALT.snack }),
  packaged({ id: 'p-type-butter-corn-snack', name: '버터구이 옥수수 스낵', category: 'snack', rawIngredients: '옥수수, 팜올레인유, 설탕, 가공버터, 정제소금, 탈지분유', allergyStatement: '우유, 대두 함유', cleanAlternativeIds: ALT.snack }),
  packaged({ id: 'p-type-shrimp-snack', name: '새우맛 스낵', category: 'snack', rawIngredients: '소맥분, 팜유, 새우, 감자전분, 설탕, 정제소금', allergyStatement: '밀, 새우, 대두 함유' }),
  packaged({ id: 'p-type-rice-cracker', name: '쌀과자', category: 'snack', rawIngredients: '쌀, 설탕, 팜유, 정제소금, 물엿', allergyStatement: '' }),
  packaged({ id: 'p-type-marshmallow-cake', name: '마시멜로 초코 케이크', category: 'snack', rawIngredients: '밀가루, 설탕, 쇼트닝, 물엿, 코코아분말, 전란액, 탈지분유, 젤라틴, 유청분말', allergyStatement: '밀, 우유, 계란, 대두, 돼지고기 함유', cleanAlternativeIds: ALT.sweet }),
  packaged({ id: 'p-type-butter-cookie', name: '버터쿠키', category: 'snack', rawIngredients: '밀가루, 버터, 설탕, 계란, 탈지분유, 정제소금', allergyStatement: '밀, 우유, 계란 함유', cleanAlternativeIds: ALT.sweet }),
  packaged({ id: 'p-type-choco-chip-cookie', name: '초코칩 쿠키', category: 'snack', rawIngredients: '밀가루, 설탕, 쇼트닝, 초콜릿칩(설탕, 카카오매스, 카카오버터, 전지분유), 계란, 정제소금', allergyStatement: '밀, 우유, 계란, 대두 함유', cleanAlternativeIds: ALT.sweet }),
  packaged({ id: 'p-type-salt-cracker', name: '소금 크래커', category: 'snack', rawIngredients: '밀가루, 팜유, 설탕, 정제소금, 효모', allergyStatement: '밀, 대두 함유' }),
  packaged({ id: 'p-type-choco-stick', name: '초코 막대과자', category: 'snack', rawIngredients: '밀가루, 설탕, 카카오매스, 팜유, 전지분유, 카카오버터, 쇼트닝', allergyStatement: '밀, 우유, 대두 함유', cleanAlternativeIds: ALT.sweet }),
  packaged({ id: 'p-type-caramel-popcorn', name: '카라멜 팝콘', category: 'snack', rawIngredients: '옥수수, 설탕, 물엿, 버터, 팜유, 정제소금', allergyStatement: '우유 함유', cleanAlternativeIds: ALT.snack }),
  packaged({ id: 'p-type-yakgwa', name: '약과', category: 'snack', rawIngredients: '밀가루, 조청, 설탕, 대두유, 참기름, 생강', allergyStatement: '밀, 대두 함유' }),

  // ── 빵·떡 ──
  packaged({ id: 'p-type-white-bread', name: '식빵', category: 'bakery', rawIngredients: '밀가루, 정제수, 설탕, 버터, 탈지분유, 효모, 정제소금', allergyStatement: '밀, 우유, 대두 함유', cleanAlternativeIds: ALT.bread }),
  packaged({ id: 'p-type-milk-bread', name: '우유식빵', category: 'bakery', rawIngredients: '밀가루, 우유, 정제수, 설탕, 버터, 효모, 정제소금', allergyStatement: '밀, 우유 함유', cleanAlternativeIds: ALT.bread }),
  packaged({ id: 'p-type-croissant', name: '크루아상', category: 'bakery', rawIngredients: '밀가루, 버터, 정제수, 설탕, 계란, 효모, 탈지분유, 정제소금', allergyStatement: '밀, 우유, 계란 함유', cleanAlternativeIds: ALT.bread }),
  packaged({ id: 'p-type-baguette', name: '바게트', category: 'bakery', rawIngredients: '밀가루, 정제수, 효모, 정제소금', allergyStatement: '밀 함유' }),
  packaged({ id: 'p-type-castella', name: '카스텔라', category: 'bakery', rawIngredients: '계란, 밀가루, 설탕, 물엿, 우유', allergyStatement: '계란, 밀, 우유 함유', cleanAlternativeIds: ALT.bread }),
  packaged({ id: 'p-type-soboro', name: '소보로빵', category: 'bakery', rawIngredients: '밀가루, 설탕, 마가린, 땅콩버터, 계란, 탈지분유, 효모', allergyStatement: '밀, 우유, 계란, 땅콩, 대두 함유', cleanAlternativeIds: ALT.bread }),
  packaged({ id: 'p-type-redbean-bread', name: '단팥빵(포장)', category: 'bakery', rawIngredients: '밀가루, 팥앙금(팥, 설탕, 물엿), 설탕, 마가린, 계란, 탈지분유, 효모', allergyStatement: '밀, 우유, 계란, 대두 함유', cleanAlternativeIds: ALT.bread }),
  packaged({ id: 'p-type-bagel', name: '플레인 베이글', category: 'bakery', rawIngredients: '밀가루, 정제수, 설탕, 효모, 정제소금', allergyStatement: '밀 함유' }),
  packaged({ id: 'p-type-muffin', name: '머핀', category: 'bakery', rawIngredients: '밀가루, 설탕, 계란, 대두유, 우유, 베이킹파우더', allergyStatement: '밀, 계란, 대두, 우유 함유', cleanAlternativeIds: ALT.bread }),
  packaged({ id: 'p-type-glazed-donut', name: '설탕 글레이즈 도넛', category: 'bakery', rawIngredients: '밀가루, 설탕, 팜유, 쇼트닝, 정제수, 계란, 탈지분유, 효모', allergyStatement: '밀, 우유, 계란, 대두 함유', cleanAlternativeIds: ALT.bread }),
  packaged({ id: 'p-type-garaetteok', name: '가래떡', category: 'rice-cake', rawIngredients: '멥쌀, 정제수, 정제소금', allergyStatement: '' }),
  packaged({ id: 'p-type-injeolmi', name: '인절미', category: 'rice-cake', rawIngredients: '찹쌀, 콩가루, 설탕, 정제소금', allergyStatement: '대두 함유' }),

  // ── 초콜릿·견과 ──
  packaged({ id: 'p-type-milk-choco', name: '밀크초콜릿', category: 'confectionery', rawIngredients: '설탕, 전지분유, 카카오버터, 카카오매스, 유당, 레시틴', allergyStatement: '우유, 대두 함유', cleanAlternativeIds: ALT.sweet }),
  packaged({ id: 'p-type-white-choco', name: '화이트초콜릿', category: 'confectionery', rawIngredients: '설탕, 카카오버터, 전지분유, 유당, 레시틴', allergyStatement: '우유, 대두 함유', cleanAlternativeIds: ALT.sweet }),
  packaged({ id: 'p-type-almond-choco', name: '아몬드 초콜릿볼', category: 'confectionery', rawIngredients: '아몬드, 설탕, 카카오매스, 전지분유, 카카오버터, 유당', allergyStatement: '우유, 대두 함유', cleanAlternativeIds: ALT.sweet }),
  packaged({ id: 'p-type-peanut-caramel-bar', name: '땅콩 카라멜 초코바', category: 'confectionery', rawIngredients: '땅콩, 물엿, 설탕, 카카오매스, 전지분유, 팜유, 유당', allergyStatement: '땅콩, 우유, 대두 함유', cleanAlternativeIds: ALT.sweet }),
  packaged({ id: 'p-type-mixed-nuts', name: '믹스 견과(건과일 포함)', category: 'nuts', rawIngredients: '아몬드, 호두, 캐슈넛, 건크랜베리(크랜베리, 설탕, 해바라기유)', allergyStatement: '호두 함유' }),
  packaged({ id: 'p-type-walnut', name: '호두', category: 'nuts', rawIngredients: '호두', allergyStatement: '호두 함유' }),
  packaged({ id: 'p-type-roasted-peanut', name: '볶음땅콩', category: 'nuts', rawIngredients: '땅콩, 정제소금', allergyStatement: '땅콩 함유' }),
  packaged({ id: 'p-type-honey-butter-almond', name: '허니버터 아몬드', category: 'nuts', rawIngredients: '아몬드, 설탕, 버터, 벌꿀, 탈지분유, 정제소금', allergyStatement: '우유 함유', cleanAlternativeIds: ALT.snack }),
  packaged({ id: 'p-type-peanut-butter', name: '땅콩버터', category: 'nuts', rawIngredients: '땅콩, 설탕, 팜유, 정제소금', allergyStatement: '땅콩 함유' }),

  // ── 아이스크림 ──
  packaged({ id: 'p-type-vanilla-ice', name: '바닐라 아이스크림', category: 'ice-cream', rawIngredients: '원유, 정제수, 설탕, 유크림, 물엿, 혼합분유, 바닐라향', allergyStatement: '우유 함유', cleanAlternativeIds: ALT.sweet }),
  packaged({ id: 'p-type-choco-cone', name: '초코 아이스크림콘', category: 'ice-cream', rawIngredients: '원유, 설탕, 밀가루, 물엿, 코코아분말, 유크림, 팜유, 혼합분유', allergyStatement: '우유, 밀, 대두 함유', cleanAlternativeIds: ALT.sweet }),
  packaged({ id: 'p-type-ice-sandwich', name: '쿠키 아이스크림 샌드', category: 'ice-cream', rawIngredients: '원유, 밀가루, 설탕, 물엿, 쇼트닝, 유크림, 코코아분말, 혼합분유', allergyStatement: '우유, 밀, 대두 함유', cleanAlternativeIds: ALT.sweet }),

  // ── 유제품 ──
  packaged({ id: 'p-type-white-milk', name: '흰우유', category: 'dairy', rawIngredients: '원유', allergyStatement: '우유 함유', cleanAlternativeIds: ALT.milk }),
  packaged({ id: 'p-type-lowfat-milk', name: '저지방 우유', category: 'dairy', rawIngredients: '원유', allergyStatement: '우유 함유', cleanAlternativeIds: ALT.milk }),
  packaged({ id: 'p-type-coffee-milk', name: '커피맛 가공유', category: 'dairy', rawIngredients: '원유, 정제수, 설탕, 커피추출액, 탈지분유', allergyStatement: '우유 함유', cleanAlternativeIds: ALT.milk }),
  packaged({ id: 'p-type-drink-yogurt', name: '요구르트(작은 병)', category: 'dairy', rawIngredients: '정제수, 탈지분유, 액상과당, 설탕, 유산균', allergyStatement: '우유 함유', cleanAlternativeIds: ALT.milk }),
  packaged({ id: 'p-type-plain-yogurt', name: '플레인 요거트(가당)', category: 'dairy', rawIngredients: '원유, 설탕, 유크림, 유산균', allergyStatement: '우유 함유', cleanAlternativeIds: ALT.milk }),
  packaged({ id: 'p-type-greek-yogurt', name: '그릭요거트(무가당)', category: 'dairy', rawIngredients: '원유, 유크림, 유산균', allergyStatement: '우유 함유', cleanAlternativeIds: ALT.milk }),
  packaged({ id: 'p-type-strawberry-yogurt-drink', name: '마시는 딸기 요거트', category: 'dairy', rawIngredients: '원유, 정제수, 설탕, 딸기과즙, 탈지분유, 유산균', allergyStatement: '우유 함유', cleanAlternativeIds: ALT.milk }),
  packaged({ id: 'p-type-sliced-cheese', name: '슬라이스 치즈', category: 'dairy', rawIngredients: '자연치즈(체다치즈), 정제수, 버터, 탈지분유, 유화제, 정제소금', allergyStatement: '우유 함유', cleanAlternativeIds: ALT.snack }),
  packaged({ id: 'p-type-mozzarella', name: '모짜렐라 치즈', category: 'dairy', rawIngredients: '원유, 정제소금, 유산균, 응고효소', allergyStatement: '우유 함유', cleanAlternativeIds: ALT.snack }),
  packaged({ id: 'p-type-cream-cheese', name: '크림치즈', category: 'dairy', rawIngredients: '원유, 유크림, 정제소금, 유산균, 로커스트콩검', allergyStatement: '우유 함유', cleanAlternativeIds: ALT.snack }),
  packaged({ id: 'p-type-butter', name: '가염 버터', category: 'dairy', rawIngredients: '유크림, 정제소금', allergyStatement: '우유 함유', cleanAlternativeIds: ALT.snack }),

  // ── 식물성 음료 ──
  packaged({ id: 'p-type-sweet-soy', name: '가당 두유', category: 'plant-milk', rawIngredients: '정제수, 대두, 설탕, 정제소금, 탄산칼슘', allergyStatement: '대두 함유' }),
  packaged({ id: 'p-type-oat-drink', name: '무가당 귀리 음료', category: 'plant-milk', rawIngredients: '정제수, 귀리, 해바라기유, 탄산칼슘, 정제소금', allergyStatement: '' }),

  // ── 탄산·과즙·이온·에너지 음료 ──
  packaged({ id: 'p-type-cola', name: '콜라', category: 'beverage', rawIngredients: '정제수, 액상과당, 설탕, 이산화탄소, 카라멜색소, 인산, 천연향료, 카페인', allergyStatement: '' }),
  packaged({ id: 'p-type-zero-cola', name: '제로 콜라', category: 'beverage', rawIngredients: '정제수, 이산화탄소, 카라멜색소, 인산, 수크랄로스, 아세설팜칼륨, 천연향료, 카페인', allergyStatement: '' }),
  packaged({ id: 'p-type-cider', name: '사이다', category: 'beverage', rawIngredients: '정제수, 액상과당, 설탕, 이산화탄소, 구연산, 레몬라임향', allergyStatement: '' }),
  packaged({ id: 'p-type-orange-drink', name: '오렌지 과즙음료', category: 'beverage', rawIngredients: '정제수, 액상과당, 설탕, 오렌지농축과즙, 구연산, 비타민C', allergyStatement: '' }),
  packaged({ id: 'p-type-ion-drink', name: '이온음료', category: 'beverage', rawIngredients: '정제수, 액상과당, 설탕, 정제소금, 구연산, 젖산칼슘, 염화칼륨', allergyStatement: '' }),
  packaged({ id: 'p-type-energy-drink', name: '에너지 음료', category: 'beverage', rawIngredients: '정제수, 설탕, 액상과당, 구연산, 타우린, 카페인, 비타민B', allergyStatement: '' }),
  packaged({ id: 'p-type-sparkling-water', name: '플레인 탄산수', category: 'beverage', rawIngredients: '정제수, 이산화탄소', allergyStatement: '' }),
  packaged({ id: 'p-type-sikhye', name: '식혜', category: 'beverage', rawIngredients: '정제수, 쌀, 설탕, 엿기름', allergyStatement: '' }),
  packaged({ id: 'p-type-canned-peach', name: '황도 통조림', category: 'fruit', rawIngredients: '황도, 정제수, 설탕, 액상과당', allergyStatement: '복숭아 함유' }),

  // ── 차·커피 ──
  packaged({ id: 'p-type-green-tea', name: '녹차 티백', category: 'tea', rawIngredients: '녹차잎', allergyStatement: '' }),
  packaged({ id: 'p-type-barley-tea', name: '보리차 음료', category: 'tea', rawIngredients: '정제수, 볶은보리', allergyStatement: '' }),
  packaged({ id: 'p-type-corn-silk-tea', name: '옥수수수염차 음료', category: 'tea', rawIngredients: '정제수, 옥수수수염추출액, 볶은옥수수', allergyStatement: '' }),
  packaged({ id: 'p-type-milk-tea', name: '병 밀크티', category: 'tea', rawIngredients: '정제수, 우유, 설탕, 홍차추출액, 탈지분유', allergyStatement: '우유 함유', cleanAlternativeIds: ['p-type-green-tea', 'p-type-barley-tea'] }),
  packaged({ id: 'p-type-cold-brew', name: '무가당 콜드브루 커피', category: 'coffee', rawIngredients: '정제수, 커피추출액', allergyStatement: '' }),
  packaged({ id: 'p-type-cup-latte', name: '컵 카페라떼', category: 'coffee', rawIngredients: '원유, 정제수, 커피추출액, 설탕, 탈지분유', allergyStatement: '우유 함유', cleanAlternativeIds: ALT.coffee }),
  packaged({ id: 'p-type-instant-black', name: '인스턴트 블랙커피 스틱', category: 'coffee', rawIngredients: '인스턴트커피', allergyStatement: '' }),
  packaged({ id: 'p-type-creamer', name: '커피 크리머(분말)', category: 'coffee', rawIngredients: '물엿, 식물성경화유, 카제인나트륨, 제이인산칼륨', allergyStatement: '우유 함유', cleanAlternativeIds: ALT.coffee }),

  // ── 간편식 ──
  packaged({ id: 'p-type-meat-dumpling', name: '고기만두(냉동)', category: 'frozen', rawIngredients: '만두피(소맥분, 정제수, 정제소금), 돼지고기, 양배추, 두부, 당면, 대파, 간장, 설탕, 참기름', allergyStatement: '밀, 돼지고기, 대두 함유' }),
  packaged({ id: 'p-type-instant-rice', name: '즉석 흰쌀밥', category: 'meal', rawIngredients: '쌀, 정제수', allergyStatement: '' }),
  packaged({ id: 'p-type-brown-rice', name: '즉석 현미밥', category: 'meal', rawIngredients: '현미, 정제수', allergyStatement: '' }),
  packaged({ id: 'p-type-bulgogi-cup-rice', name: '불고기 컵밥', category: 'meal', rawIngredients: '쌀밥(쌀, 정제수), 불고기소스(간장, 설탕, 물엿, 배농축액), 쇠고기, 양파', allergyStatement: '대두, 밀, 쇠고기 함유' }),
  packaged({ id: 'p-type-frozen-pizza', name: '냉동 콤비네이션 피자', category: 'frozen', rawIngredients: '밀가루, 모짜렐라치즈, 토마토소스(토마토페이스트, 설탕), 페퍼로니(돼지고기, 정제소금), 정제수, 피망, 양파, 효모', allergyStatement: '밀, 우유, 돼지고기, 토마토, 대두 함유', cleanAlternativeIds: ALT.dish }),
  packaged({ id: 'p-type-frozen-hotdog', name: '냉동 핫도그', category: 'frozen', rawIngredients: '소시지(돼지고기, 닭고기, 정제수, 변성전분), 밀가루, 설탕, 대두유, 탈지분유, 효모, 빵가루', allergyStatement: '밀, 돼지고기, 닭고기, 우유, 대두 함유', cleanAlternativeIds: ALT.meat }),
  packaged({ id: 'p-type-frozen-fried-rice', name: '냉동 새우볶음밥', category: 'frozen', rawIngredients: '쌀밥, 새우, 대두유, 계란, 당근, 양파, 정제소금', allergyStatement: '새우, 계란, 대두 함유' }),
  packaged({ id: 'p-type-tteokbokki-kit', name: '떡볶이 밀키트', category: 'meal', rawIngredients: '떡(쌀, 정제수, 정제소금), 고추장, 설탕, 물엿, 고춧가루, 어묵(연육, 소맥분)', allergyStatement: '밀, 대두 함유' }),
  packaged({ id: 'p-type-cream-pasta-sauce', name: '크림 파스타 소스', category: 'sauce', rawIngredients: '정제수, 우유, 유크림, 버터, 밀가루, 치즈분말, 정제소금', allergyStatement: '우유, 밀 함유', cleanAlternativeIds: ['p-type-tomato-pasta-sauce', 'p-tofu-noodle'] }),
  packaged({ id: 'p-type-tomato-pasta-sauce', name: '토마토 파스타 소스', category: 'sauce', rawIngredients: '토마토, 토마토페이스트, 양파, 설탕, 올리브유, 정제소금, 마늘', allergyStatement: '토마토 함유' }),
  packaged({ id: 'p-type-cream-soup', name: '크림수프(분말)', category: 'meal', rawIngredients: '밀가루, 탈지분유, 옥수수전분, 버터, 설탕, 정제소금, 양파분말', allergyStatement: '밀, 우유, 대두 함유', cleanAlternativeIds: ALT.dish }),
  packaged({ id: 'p-type-jjajang-pouch', name: '즉석 짜장(파우치)', category: 'meal', rawIngredients: '정제수, 춘장, 돼지고기, 양파, 감자, 설탕, 변성전분, 팜유', allergyStatement: '밀, 대두, 돼지고기 함유' }),
  packaged({ id: 'p-type-tuna-mayo-onigiri', name: '참치마요 삼각김밥', category: 'meal', rawIngredients: '쌀밥(쌀, 정제수), 참치마요(참치, 마요네즈(대두유, 난황, 설탕, 양조식초)), 김, 간장', allergyStatement: '대두, 계란, 밀 함유' }),
  packaged({ id: 'p-type-ham-cheese-sandwich', name: '햄치즈 샌드위치', category: 'meal', rawIngredients: '식빵(밀가루, 설탕, 버터, 탈지분유), 햄(돼지고기, 정제수, 정제소금), 슬라이스치즈, 마요네즈, 양상추', allergyStatement: '밀, 우유, 돼지고기, 계란, 대두 함유', cleanAlternativeIds: ALT.bread }),

  // ── 육가공·수산가공 ──
  packaged({ id: 'p-type-canned-ham', name: '통조림 햄', category: 'meat', rawIngredients: '돼지고기, 닭고기, 정제수, 감자전분, 정제소금, 설탕, 분리대두단백', allergyStatement: '돼지고기, 닭고기, 대두 함유' }),
  packaged({ id: 'p-type-bacon', name: '베이컨', category: 'meat', rawIngredients: '돼지고기, 정제소금, 설탕, 아질산나트륨', allergyStatement: '돼지고기 함유' }),
  packaged({ id: 'p-type-frank-sausage', name: '프랑크 소시지', category: 'meat', rawIngredients: '돼지고기, 닭고기, 정제수, 변성전분, 정제소금, 설탕, 분리대두단백', allergyStatement: '돼지고기, 닭고기, 대두 함유' }),
  packaged({ id: 'p-type-chicken-nugget', name: '치킨너겟(냉동)', category: 'meat', rawIngredients: '닭고기, 빵가루(밀가루, 설탕, 효모, 정제소금), 밀가루, 대두유, 옥수수전분, 정제소금, 탈지분유', allergyStatement: '닭고기, 밀, 대두, 우유 함유', cleanAlternativeIds: ALT.meat }),
  packaged({ id: 'p-type-tteokgalbi', name: '떡갈비(냉동)', category: 'meat', rawIngredients: '돼지고기, 닭고기, 양파, 설탕, 간장, 빵가루, 물엿, 마늘', allergyStatement: '돼지고기, 닭고기, 대두, 밀 함유' }),
  packaged({ id: 'p-type-beef-jerky', name: '육포', category: 'meat', rawIngredients: '쇠고기, 설탕, 간장, 물엿, 정제소금, 후추', allergyStatement: '쇠고기, 대두, 밀 함유' }),
  packaged({ id: 'p-type-smoked-chicken', name: '훈제 닭가슴살', category: 'protein', rawIngredients: '닭가슴살, 정제소금, 마늘, 후추', allergyStatement: '닭고기 함유' }),
  packaged({ id: 'p-type-canned-tuna', name: '참치 통조림', category: 'seafood', rawIngredients: '가다랑어, 대두유, 정제소금', allergyStatement: '대두 함유' }),
  packaged({ id: 'p-type-fish-cake', name: '사각 어묵', category: 'seafood', rawIngredients: '연육, 밀가루, 정제수, 감자전분, 설탕, 대두유, 정제소금', allergyStatement: '밀, 대두 함유' }),
  packaged({ id: 'p-type-crab-stick', name: '게맛살', category: 'seafood', rawIngredients: '연육, 정제수, 감자전분, 밀가루, 설탕, 게추출물, 정제소금', allergyStatement: '밀, 게, 대두 함유' }),
  packaged({ id: 'p-type-seasoned-laver', name: '조미김', category: 'seafood', rawIngredients: '김, 들기름, 정제소금', allergyStatement: '' }),
  packaged({ id: 'p-type-dried-squid', name: '조미 오징어채', category: 'seafood', rawIngredients: '오징어, 설탕, 정제소금, 물엿, 소르비톨', allergyStatement: '오징어 함유' }),
  packaged({ id: 'p-type-canned-mackerel', name: '고등어 통조림', category: 'seafood', rawIngredients: '고등어, 정제수, 정제소금', allergyStatement: '고등어 함유' }),

  // ── 소스·장류 ──
  packaged({ id: 'p-type-gochujang', name: '고추장', category: 'sauce', rawIngredients: '물엿, 고춧가루, 쌀, 정제소금, 대두, 밀가루', allergyStatement: '대두, 밀 함유' }),
  packaged({ id: 'p-type-doenjang', name: '된장', category: 'sauce', rawIngredients: '대두, 정제소금, 밀가루, 정제수', allergyStatement: '대두, 밀 함유' }),
  packaged({ id: 'p-type-ketchup', name: '토마토케첩', category: 'sauce', rawIngredients: '토마토페이스트, 설탕, 정제수, 액상과당, 양조식초, 정제소금', allergyStatement: '토마토 함유' }),
  packaged({ id: 'p-type-mayonnaise', name: '마요네즈', category: 'sauce', rawIngredients: '대두유, 난황, 정제수, 설탕, 양조식초, 정제소금', allergyStatement: '계란, 대두 함유' }),
  // 돈가스 소스는 상품마다 우유가 들어가기도 해서 알레르기 표시에 적는다.
  packaged({ id: 'p-type-tonkatsu-sauce', name: '돈가스 소스', category: 'sauce', rawIngredients: '정제수, 설탕, 토마토페이스트, 간장, 물엿, 밀가루, 사과퓨레, 양조식초', allergyStatement: '대두, 밀, 토마토, 우유 함유' }),
  packaged({ id: 'p-type-soy-sauce', name: '진간장', category: 'sauce', rawIngredients: '정제수, 탈지대두, 소맥, 정제소금, 액상과당', allergyStatement: '대두, 밀 함유' }),
  packaged({ id: 'p-type-ssamjang', name: '쌈장', category: 'sauce', rawIngredients: '된장, 고추장, 물엿, 설탕, 마늘, 참기름', allergyStatement: '대두, 밀 함유' }),
  packaged({ id: 'p-type-bulgogi-marinade', name: '불고기 양념', category: 'sauce', rawIngredients: '간장, 설탕, 배농축액, 물엿, 마늘, 참기름', allergyStatement: '대두, 밀 함유' }),

  // ── 시리얼·단백질 ──
  packaged({ id: 'p-type-choco-cereal', name: '초코 시리얼', category: 'cereal', rawIngredients: '밀가루, 설탕, 옥수수가루, 코코아분말, 물엿, 정제소금', allergyStatement: '밀, 대두 함유' }),
  packaged({ id: 'p-type-granola', name: '그래놀라', category: 'cereal', rawIngredients: '귀리, 설탕, 현미, 해바라기유, 벌꿀, 건포도, 아몬드', allergyStatement: '' }),
  packaged({ id: 'p-type-oatmeal', name: '오트밀(무가당)', category: 'cereal', rawIngredients: '귀리', allergyStatement: '' }),
  packaged({ id: 'p-type-protein-bar', name: '단백질바', category: 'protein', rawIngredients: '분리유청단백, 물엿, 땅콩, 코코아분말, 분리대두단백, 설탕, 팜유', allergyStatement: '우유, 대두, 땅콩 함유', cleanAlternativeIds: ['p-baked-egg', 'p-almond'] }),
  packaged({ id: 'p-type-soy-protein', name: '대두 단백질 음료', category: 'protein', rawIngredients: '정제수, 분리대두단백, 코코아분말, 정제소금, 수크랄로스', allergyStatement: '대두 함유' }),

  // ── 과일 ──
  fresh({ id: 'p-type-banana', name: '바나나', rawIngredients: '바나나', allergyStatement: '' }),
  fresh({ id: 'p-type-apple', name: '사과', rawIngredients: '사과', allergyStatement: '' }),
  fresh({ id: 'p-type-cherry-tomato', name: '방울토마토', rawIngredients: '방울토마토', allergyStatement: '토마토 함유' }),

  // ── 조리 음식(식당에서 먹는 음식의 흔한 구성) ──
  cooked({ id: 'p-type-gimbap', name: '김밥', rawIngredients: '쌀밥, 김, 단무지, 햄, 계란, 시금치, 당근, 어묵, 참기름, 설탕', allergyStatement: '대두, 밀, 계란, 돼지고기 함유' }),
  cooked({ id: 'p-type-bibimbap', name: '비빔밥', rawIngredients: '쌀밥, 콩나물, 시금치, 고사리, 당근, 계란, 쇠고기, 고추장(물엿, 고춧가루, 쌀, 정제소금), 참기름', allergyStatement: '대두, 밀, 계란, 쇠고기 함유' }),
  cooked({ id: 'p-type-kimchi-stew', name: '김치찌개', rawIngredients: '배추김치, 돼지고기, 두부, 양파, 대파, 고춧가루, 정제수', allergyStatement: '대두, 새우, 돼지고기 함유' }),
  cooked({ id: 'p-type-doenjang-stew', name: '된장찌개', rawIngredients: '정제수, 된장, 두부, 애호박, 감자, 양파, 대파, 고춧가루', allergyStatement: '대두, 밀 함유' }),
  cooked({ id: 'p-type-sundubu-stew', name: '순두부찌개', rawIngredients: '순두부, 정제수, 바지락, 계란, 대파, 고춧가루, 돼지고기, 고추기름', allergyStatement: '대두, 계란, 조개류, 돼지고기 함유' }),
  cooked({ id: 'p-type-budae-stew', name: '부대찌개', rawIngredients: '햄, 소시지, 라면사리(소맥분, 팜유), 배추김치, 두부, 대파, 고추장, 슬라이스치즈', allergyStatement: '돼지고기, 밀, 대두, 우유 함유', cleanAlternativeIds: ALT.dish }),
  cooked({ id: 'p-type-bulgogi', name: '불고기', rawIngredients: '쇠고기, 간장, 설탕, 양파, 배즙, 대파, 마늘, 참기름', allergyStatement: '쇠고기, 대두, 밀 함유' }),
  cooked({ id: 'p-type-jeyuk', name: '제육볶음', rawIngredients: '돼지고기, 양파, 고추장, 설탕, 고춧가루, 간장, 대파, 마늘', allergyStatement: '돼지고기, 대두, 밀 함유' }),
  cooked({ id: 'p-type-samgyeopsal', name: '삼겹살구이', rawIngredients: '돼지고기, 정제소금', allergyStatement: '돼지고기 함유' }),
  cooked({ id: 'p-type-bossam', name: '보쌈', rawIngredients: '돼지고기, 된장, 대파, 마늘, 생강', allergyStatement: '돼지고기, 대두, 밀 함유' }),
  cooked({ id: 'p-type-dakgalbi', name: '닭갈비', rawIngredients: '닭고기, 양배추, 고구마, 떡(쌀), 고추장, 설탕, 간장, 고춧가루', allergyStatement: '닭고기, 대두, 밀 함유' }),
  cooked({ id: 'p-type-naengmyeon', name: '물냉면', rawIngredients: '냉면(메밀가루, 소맥분, 감자전분), 육수(쇠고기, 정제수, 동치미국물, 설탕, 식초), 오이, 배, 삶은계란', allergyStatement: '메밀, 밀, 쇠고기, 계란 함유' }),
  cooked({ id: 'p-type-kalguksu', name: '칼국수', rawIngredients: '칼국수면(밀가루, 정제수, 정제소금), 바지락, 애호박, 감자, 대파, 멸치육수', allergyStatement: '밀, 조개류 함유' }),
  cooked({ id: 'p-type-jjajangmyeon', name: '짜장면', rawIngredients: '중화면(밀가루, 정제수, 정제소금), 춘장, 돼지고기, 양파, 양배추, 설탕, 식용유, 감자전분', allergyStatement: '밀, 대두, 돼지고기 함유' }),
  cooked({ id: 'p-type-jjamppong', name: '짬뽕', rawIngredients: '중화면(밀가루, 정제수, 정제소금), 오징어, 홍합, 새우, 양배추, 양파, 고춧가루, 고추기름, 돼지고기', allergyStatement: '밀, 오징어, 조개류, 새우, 돼지고기 함유' }),
  cooked({ id: 'p-type-tangsuyuk', name: '탕수육', rawIngredients: '돼지고기튀김(돼지고기, 감자전분, 밀가루, 대두유), 탕수소스(설탕, 물엿, 식초, 정제수, 감자전분), 양파, 당근, 오이', allergyStatement: '돼지고기, 밀, 대두 함유' }),
  cooked({ id: 'p-type-donkatsu', name: '돈가스', rawIngredients: '돼지고기, 빵가루, 밀가루, 계란, 튀김기름(대두유), 돈가스소스(정제수, 설탕, 토마토페이스트, 간장, 밀가루)', allergyStatement: '돼지고기, 밀, 계란, 대두, 토마토, 우유 함유', cleanAlternativeIds: ALT.dish }),
  cooked({ id: 'p-type-sushi', name: '모둠초밥', rawIngredients: '쌀밥, 연어, 광어, 참치, 새우, 식초, 설탕, 정제소금, 고추냉이', allergyStatement: '새우 함유' }),
  cooked({ id: 'p-type-tteokbokki', name: '떡볶이', rawIngredients: '떡(쌀, 정제수), 고추장, 설탕, 물엿, 어묵, 대파, 고춧가루', allergyStatement: '밀, 대두 함유' }),
  cooked({ id: 'p-type-sundae', name: '순대', rawIngredients: '돼지창자, 당면(고구마전분), 돼지피, 찹쌀, 양배추, 대파, 정제소금', allergyStatement: '돼지고기 함유' }),
  cooked({ id: 'p-type-cheeseburger', name: '치즈버거', category: 'fast-food', rawIngredients: '번(밀가루, 설탕, 효모), 쇠고기패티, 슬라이스치즈, 피클, 양파, 케첩, 머스터드', allergyStatement: '밀, 우유, 쇠고기, 대두, 토마토 함유', cleanAlternativeIds: ALT.dish }),
  cooked({ id: 'p-type-bulgogi-burger', name: '불고기버거', category: 'fast-food', rawIngredients: '번(밀가루, 설탕, 효모), 돼지고기패티, 불고기소스(간장, 설탕, 물엿), 양상추, 마요네즈', allergyStatement: '밀, 우유, 돼지고기, 대두, 계란 함유', cleanAlternativeIds: ALT.dish }),
  cooked({ id: 'p-type-fries', name: '감자튀김', category: 'fast-food', rawIngredients: '감자, 튀김기름(대두유), 정제소금', allergyStatement: '대두 함유' }),
  cooked({ id: 'p-type-pepperoni-pizza', name: '페퍼로니 피자', category: 'fast-food', rawIngredients: '도우(밀가루, 정제수, 설탕, 대두유, 효모), 모짜렐라치즈, 토마토소스, 페퍼로니(돼지고기, 정제소금)', allergyStatement: '밀, 우유, 돼지고기, 토마토, 대두 함유', cleanAlternativeIds: ALT.dish }),
  cooked({ id: 'p-type-fried-chicken', name: '후라이드치킨', category: 'fast-food', rawIngredients: '닭고기, 튀김가루(밀가루, 옥수수전분, 정제소금), 튀김기름(대두유), 마늘분말', allergyStatement: '닭고기, 밀, 대두, 우유 함유', cleanAlternativeIds: ALT.dish }),
  cooked({ id: 'p-type-yangnyeom-chicken', name: '양념치킨', category: 'fast-food', rawIngredients: '닭고기, 튀김가루(밀가루, 옥수수전분), 튀김기름(대두유), 양념소스(물엿, 고추장, 설탕, 케첩, 마늘)', allergyStatement: '닭고기, 밀, 대두, 토마토, 우유 함유', cleanAlternativeIds: ALT.dish }),
  cooked({ id: 'p-type-cream-pasta', name: '크림 파스타', rawIngredients: '스파게티면(듀럼밀 세몰리나), 생크림, 우유, 베이컨, 양파, 버터, 파마산치즈, 마늘', allergyStatement: '밀, 우유, 돼지고기 함유', cleanAlternativeIds: ALT.dish }),
  cooked({ id: 'p-type-curry-rice', name: '카레라이스', rawIngredients: '쌀밥, 카레소스(정제수, 밀가루, 카레분, 팜유, 설탕), 감자, 당근, 양파, 돼지고기', allergyStatement: '밀, 우유, 대두, 돼지고기 함유', cleanAlternativeIds: ALT.dish }),
  cooked({ id: 'p-type-omurice', name: '오므라이스', rawIngredients: '쌀밥, 계란, 케첩, 양파, 당근, 햄, 우유, 버터, 대두유', allergyStatement: '계란, 우유, 토마토, 돼지고기, 대두 함유', cleanAlternativeIds: ALT.dish }),
  cooked({ id: 'p-type-hamburg-steak', name: '함박스테이크', rawIngredients: '다진쇠고기, 다진돼지고기, 양파, 빵가루, 계란, 우유, 데미글라스소스(정제수, 밀가루, 버터, 설탕)', allergyStatement: '쇠고기, 돼지고기, 밀, 계란, 우유 함유', cleanAlternativeIds: ALT.dish }),
  cooked({ id: 'p-type-kimchi-fried-rice', name: '김치볶음밥', rawIngredients: '쌀밥, 배추김치, 햄, 대두유, 대파, 고춧가루, 간장, 설탕, 계란', allergyStatement: '대두, 밀, 돼지고기, 계란, 새우 함유' }),
  cooked({ id: 'p-type-japchae', name: '잡채', rawIngredients: '당면(고구마전분), 시금치, 당근, 양파, 쇠고기, 간장, 설탕, 참기름', allergyStatement: '대두, 밀, 쇠고기 함유' }),
  cooked({ id: 'p-type-pajeon', name: '해물파전', rawIngredients: '밀가루, 쪽파, 오징어, 새우, 계란, 대두유, 정제소금', allergyStatement: '밀, 오징어, 새우, 계란, 대두 함유' }),
  cooked({ id: 'p-type-steamed-egg', name: '계란찜', rawIngredients: '계란, 정제수, 새우젓, 대파', allergyStatement: '계란, 새우 함유' }),
  cooked({ id: 'p-type-grilled-mackerel', name: '고등어구이', rawIngredients: '고등어, 정제소금', allergyStatement: '고등어 함유' }),
  cooked({ id: 'p-type-green-salad', name: '그린 샐러드(오일 드레싱)', rawIngredients: '양상추, 로메인, 방울토마토, 오이, 올리브유, 발사믹식초, 정제소금', allergyStatement: '토마토 함유' }),
  cooked({ id: 'p-type-chicken-salad', name: '닭가슴살 샐러드', rawIngredients: '양상추, 닭가슴살, 방울토마토, 옥수수, 오이, 오리엔탈드레싱(간장, 설탕, 식초, 올리브유)', allergyStatement: '닭고기, 토마토, 대두, 밀 함유' }),
  cooked({ id: 'p-type-pho', name: '쌀국수', rawIngredients: '쌀국수면(쌀, 타피오카전분), 쇠고기, 쇠고기육수, 숙주, 양파, 고수, 피시소스', allergyStatement: '쇠고기 함유' }),
  cooked({ id: 'p-type-malatang', name: '마라탕', rawIngredients: '정제수, 마라소스(우지, 고추, 화자오, 대두유, 설탕), 분모자(감자전분), 중국당면, 청경채, 숙주, 두부, 쇠고기, 어묵', allergyStatement: '대두, 쇠고기, 밀 함유' }),
  cooked({ id: 'p-type-pork-gukbap', name: '돼지국밥', rawIngredients: '돼지뼈육수, 돼지고기, 쌀밥, 대파, 새우젓, 부추', allergyStatement: '돼지고기, 새우 함유' }),
  cooked({ id: 'p-type-galbitang', name: '갈비탕', rawIngredients: '쇠갈비, 정제수, 무, 당면, 대파, 마늘, 간장', allergyStatement: '쇠고기, 대두, 밀 함유' }),
  cooked({ id: 'p-type-samgyetang', name: '삼계탕', rawIngredients: '닭고기, 찹쌀, 인삼, 대추, 마늘, 정제수', allergyStatement: '닭고기 함유' }),
  cooked({ id: 'p-type-gamjatang', name: '감자탕', rawIngredients: '돼지등뼈, 감자, 우거지, 들깨가루, 된장, 고춧가루, 대파', allergyStatement: '돼지고기, 대두, 밀 함유' }),
  cooked({ id: 'p-type-tteokguk', name: '떡국', rawIngredients: '떡(쌀), 쇠고기, 계란, 대파, 김, 사골육수', allergyStatement: '쇠고기, 계란 함유' }),
  cooked({ id: 'p-type-udon', name: '우동', rawIngredients: '우동면(소맥분, 정제수, 감자전분), 어묵, 쑥갓, 유부, 가쓰오육수, 간장', allergyStatement: '밀, 대두 함유' }),
  cooked({ id: 'p-type-soba', name: '메밀소바', rawIngredients: '메밀면(메밀가루, 소맥분), 쯔유(간장, 설탕, 가다랑어포), 무, 김, 고추냉이', allergyStatement: '메밀, 밀, 대두 함유' }),
];
