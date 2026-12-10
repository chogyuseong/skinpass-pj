/**
 * 앱에 내장된 상품과 메뉴. 서버에 닿지 않을 때와, 서버 응답이 오기 전 첫 화면에 쓴다.
 *
 * 고칠 때
 * 1. 값을 바꾸면 UPDATED 날짜를 올린다. D1의 날짜가 같거나 새로우면 시드가 D1을 바꾸지 못한다.
 * 2. npm run seed:generate로 db/seed.sql을 다시 만든다. 빠뜨리면 tests/seedData.test.ts가 실패한다.
 * 3. cleanAlternativeIds에는 알려진 표기에 우유가 없는 상품만 넣는다(포장지 검수는 아니다). 테스트가 CLEAN 등급인지 검사한다.
 *    차단 모드에서는 여기 있어도 포장지로 확인한 상품만 추천된다.
 * 4. 추정한 바코드를 넣지 않는다. 다른 상품으로 잘못 인식된다.
 * 5. 근거 수준을 sourceNote에 적는다. 화면에 그대로 나온다.
 */

import type { DairyStatus, FranchiseCategory, FranchiseMenu, Product } from '../types/domain.ts';

const UPDATED = '2026-11-30';
const ESTIMATED = '제품 유형 기준 추정 정보입니다. 구매 전 포장지의 원재료명과 알레르기 표시를 확인하세요.';
const RETAIL = '알레르기 표시는 판매처 표기 기준이며 일부 원재료는 추정입니다. 포장지를 확인하세요.';

const OFF = '바코드, 원재료, 영양 정보는 이용자 참여 자료인 Open Food Facts(ODbL) 기준입니다. 포장지를 확인하세요.';
const RETAIL_OFF = '바코드는 Open Food Facts(ODbL), 알레르기 표시는 판매처 표기 기준이며 나머지는 추정입니다. 포장지를 확인하세요.';

/**
 * 특정 상품이 아니라 제품 유형을 나타내는 항목의 브랜드 자리에 쓴다(예: 다크초콜릿 85%).
 * 같은 이름의 실제 상품에는 우유가 들어 있을 수 있으므로 상품처럼 보이게 하지 않고, 바코드도 넣지 않는다.
 * 실제 상품으로 바꿀 때는 새 ID로 추가한다.
 */
export const TYPE_EXAMPLE_BRAND = '제품 유형 예시';
const TYPE_EXAMPLE = '특정 상품이 아닌 제품 유형의 예시입니다. 같은 종류라도 상품에 따라 우유가 들어 있을 수 있습니다. 포장지를 확인하세요.';

type Seed = Pick<Product, 'id' | 'name' | 'brand' | 'category' | 'rawIngredients' | 'allergyStatement'> &
  Partial<Product>;

const product = (seed: Seed): Product => ({
  barcode: null,
  crossContaminationText: '',
  sugarG: null,
  transFatG: null,
  carbsG: null,
  fiberG: null,
  cleanAlternativeIds: [],
  affiliateUrl: null,
  sourceNote: ESTIMATED,
  // 내장 시드는 포장지로 확인한 것이 아니므로 항상 비워 둔다.
  milkOnLabel: null,
  verifiedOn: null,
  updatedAt: UPDATED,
  ...seed,
});

// 바코드는 공개 데이터베이스(Open Food Facts)에서 확인된 것만 넣는다. 추정 바코드는 다른 상품으로 오인되므로 금지.
export const PRODUCTS: readonly Product[] = [
  product({ id: 'p-shin-black', name: '신라면 블랙', brand: '농심', category: 'ramen', rawIngredients: '소맥분, 변성전분, 팜유, 정제소금, 설탕, 간장분말, 사골추출물분말', allergyStatement: '밀, 대두, 계란, 우유, 땅콩, 새우, 닭고기, 돼지고기, 쇠고기 함유', crossContaminationText: '메밀, 잣, 고등어, 게, 토마토, 호두, 오징어, 조개류를 사용한 제품과 같은 시설에서 제조', cleanAlternativeIds: ['p-tofu-noodle', 'p-baked-egg'], sourceNote: RETAIL }),
  product({ id: 'p-sarigomtang', name: '사리곰탕 큰사발면', brand: '농심', category: 'ramen', rawIngredients: '소맥분, 변성전분, 팜유, 사골농축액, 정제소금, 옥수수전분', allergyStatement: '밀, 대두, 우유, 계란, 쇠고기 함유', cleanAlternativeIds: ['p-tofu-noodle'], sourceNote: RETAIL }),
  product({ id: 'p-maxim-mocha', barcode: '8801037006391', name: '맥심 모카골드 마일드 커피믹스', brand: '동서식품', category: 'coffee', rawIngredients: '커피, 설탕, 식물성크림(물엿, 식물성경화유, 카제인, 제이인산칼륨, 제삼인산칼슘)', allergyStatement: '우유 함유', sugarG: 6, transFatG: 0, cleanAlternativeIds: ['p-americano'], sourceNote: OFF }),
  product({ id: 'p-type-coolpis-peach', name: '복숭아맛 음료', brand: TYPE_EXAMPLE_BRAND, category: 'beverage', rawIngredients: '정제수, 액상과당, 설탕, 탈지분유, 복숭아농축과즙, 구연산', allergyStatement: '우유, 복숭아 함유', sugarG: 20, cleanAlternativeIds: ['p-trevi'], sourceNote: TYPE_EXAMPLE, updatedAt: '2026-12-05' }),
  product({ id: 'p-type-ottogi-curry', name: '카레 약간매운맛', brand: TYPE_EXAMPLE_BRAND, category: 'sauce', rawIngredients: '밀가루, 팜유, 카레분, 옥수수전분, 정제소금, 설탕, 탈지분유', allergyStatement: '밀, 우유, 대두, 쇠고기 함유', sugarG: 3, cleanAlternativeIds: ['p-chicken-sausage', 'p-tofu-noodle'], sourceNote: TYPE_EXAMPLE, updatedAt: '2026-12-05' }),
  product({ id: 'p-type-vienna', name: '마늘 비엔나소시지', brand: TYPE_EXAMPLE_BRAND, category: 'meat', rawIngredients: '돼지고기, 닭고기, 정제수, 변성전분, 마늘, 설탕, 카제인나트륨', allergyStatement: '돼지고기, 닭고기, 우유, 대두 함유', cleanAlternativeIds: ['p-chicken-sausage', 'p-baked-egg'], sourceNote: TYPE_EXAMPLE, updatedAt: '2026-12-05' }),
  product({ id: 'p-consomme-popcorn', name: '콘소메맛 팝콘', brand: TYPE_EXAMPLE_BRAND, category: 'snack', rawIngredients: '옥수수, 팜올레인유, 설탕, 유당, 콘소메시즈닝(탈지분유, 정제소금)', allergyStatement: '우유, 대두, 밀 함유', cleanAlternativeIds: ['p-almond'], sourceNote: TYPE_EXAMPLE }),
  product({ id: 'p-type-banana-milk', name: '바나나맛 가공유', brand: TYPE_EXAMPLE_BRAND, category: 'dairy', rawIngredients: '원유, 정제수, 설탕, 바나나농축과즙, 카로틴', allergyStatement: '우유 함유', sugarG: 27, cleanAlternativeIds: ['p-type-almond-breeze', 'p-maeil-soy'], sourceNote: TYPE_EXAMPLE, updatedAt: '2026-12-05' }),
  product({ id: 'p-choco-emong', barcode: '8801069171067', name: '초코에몽', brand: '남양유업', category: 'dairy', rawIngredients: '원유, 정제수, 설탕, 코코아분말, 혼합분유', allergyStatement: '우유 함유', crossContaminationText: '계란, 땅콩, 밀, 메밀, 호두, 복숭아, 잣, 토마토 혼입 가능', sugarG: 23, cleanAlternativeIds: ['p-type-almond-breeze', 'p-dark-choco'], sourceNote: RETAIL_OFF }),
  product({ id: 'p-honey-butter', barcode: '8801019610905', name: '허니버터칩', brand: '해태제과', category: 'snack', rawIngredients: '감자, 팜올레인유, 허니버터시즈닝(설탕, 발효버터, 탈지분유)', allergyStatement: '우유, 대두, 밀, 조개류(굴) 함유', cleanAlternativeIds: ['p-almond'], sourceNote: RETAIL_OFF }),
  product({ id: 'p-type-cream-bread', name: '크림빵', brand: TYPE_EXAMPLE_BRAND, category: 'bakery', rawIngredients: '밀가루, 설탕, 쇼트닝, 마가린, 물엿, 탈지분유, 계란', allergyStatement: '밀, 우유, 계란, 대두 함유', sugarG: 24, transFatG: 0.3, cleanAlternativeIds: ['p-baked-egg', 'p-dark-choco'], sourceNote: TYPE_EXAMPLE, updatedAt: '2026-12-05' }),
  product({ id: 'p-type-strawberry-milk', name: '딸기맛 가공유', brand: TYPE_EXAMPLE_BRAND, category: 'dairy', rawIngredients: '원유, 정제수, 액상과당, 설탕, 딸기농축과즙', allergyStatement: '우유 함유', sugarG: 21, cleanAlternativeIds: ['p-type-almond-breeze', 'p-maeil-soy'], sourceNote: TYPE_EXAMPLE, updatedAt: '2026-12-05' }),
  product({ id: 'p-buldak-carbo', barcode: '8801073250574', name: '까르보불닭볶음면', brand: '삼양식품', category: 'ramen', rawIngredients: '소맥분, 변성전분, 팜유, 밀글루텐, 정제소금, 글리세린, 대두유, 양파추출물, 덱스트린, 간장, 설탕, 말토덱스트린, 우유, 치즈, 크림, 탈지분유, 버터', allergyStatement: '밀, 우유, 대두 함유', sugarG: 9, transFatG: 0, cleanAlternativeIds: ['p-tofu-noodle'], sourceNote: OFF }),
  product({ id: 'p-type-hirice', name: '즉석 하이라이스', brand: TYPE_EXAMPLE_BRAND, category: 'sauce', rawIngredients: '정제수, 밀가루, 쇠고기, 설탕, 팜유, 토마토페이스트, 버터', allergyStatement: '밀, 우유, 대두, 쇠고기, 토마토 함유', sugarG: 7, cleanAlternativeIds: ['p-tofu-noodle', 'p-chicken-sausage'], sourceNote: TYPE_EXAMPLE, updatedAt: '2026-12-05' }),
  // 판매처 표기상 우유가 함유되어 클린 대체품으로 연결하지 않는다.
  product({ id: 'p-cup-noodle', barcode: '8801045571577', name: '컵누들 매콤한맛', brand: '오뚜기', category: 'ramen', rawIngredients: '감자전분, 정제소금, 설탕, 고춧가루, 간장분말', allergyStatement: '밀, 대두, 우유, 쇠고기, 조개류 함유', cleanAlternativeIds: ['p-tofu-noodle'], sourceNote: RETAIL_OFF }),
  product({ id: 'p-americano', name: '아메리카노 블랙', brand: TYPE_EXAMPLE_BRAND, category: 'coffee', rawIngredients: '정제수, 커피추출액', allergyStatement: '', sugarG: 0, transFatG: 0, carbsG: 1, fiberG: 0, sourceNote: TYPE_EXAMPLE }),
  product({ id: 'p-type-almond-breeze', name: '무가당 아몬드 음료', brand: TYPE_EXAMPLE_BRAND, category: 'plant-milk', rawIngredients: '정제수, 아몬드페이스트, 탄산칼슘, 해바라기유, 정제소금', allergyStatement: '', crossContaminationText: '우유, 대두, 땅콩, 밀, 계란, 토마토, 복숭아, 호두를 사용한 제품과 같은 제조시설에서 제조', sugarG: 0, transFatG: 0, sourceNote: TYPE_EXAMPLE, updatedAt: '2026-12-05' }),
  product({ id: 'p-maeil-soy', barcode: '8801121768440', name: '매일두유 99.9 플레인', brand: '매일유업', category: 'plant-milk', rawIngredients: '원액두유(대두고형분 10% 이상), 식염', allergyStatement: '대두 함유', sugarG: 1.8, transFatG: 0, sourceNote: OFF }),
  product({ id: 'p-baked-egg', name: '구운계란', brand: TYPE_EXAMPLE_BRAND, category: 'protein', rawIngredients: '계란, 정제소금', allergyStatement: '계란 함유', sugarG: 0, transFatG: 0, sourceNote: TYPE_EXAMPLE }),
  product({ id: 'p-chicken-sausage', name: '닭가슴살 소시지(무유제품)', brand: TYPE_EXAMPLE_BRAND, category: 'protein', rawIngredients: '닭가슴살, 정제수, 정제소금, 마늘분말, 후추', allergyStatement: '닭고기 함유', sugarG: 1, transFatG: 0, sourceNote: TYPE_EXAMPLE }),
  product({ id: 'p-tofu-noodle', name: '두부면', brand: '풀무원', category: 'noodle', rawIngredients: '대두, 정제수, 두부응고제', allergyStatement: '대두 함유', sugarG: 0, transFatG: 0, fiberG: 4, sourceNote: RETAIL }),
  product({ id: 'p-trevi', barcode: '8801056055202', name: '트레비 레몬', brand: '롯데칠성음료', category: 'beverage', rawIngredients: '정제수, 이산화탄소, 레몬향', allergyStatement: '', sugarG: 0, transFatG: 0, sourceNote: '바코드는 Open Food Facts 기준, 원재료와 영양 수치는 추정입니다. 포장지를 확인하세요.' }),
  product({ id: 'p-almond', name: '로스티드 아몬드', brand: TYPE_EXAMPLE_BRAND, category: 'snack', rawIngredients: '아몬드', allergyStatement: '', sugarG: 1, transFatG: 0, fiberG: 3, sourceNote: TYPE_EXAMPLE }),
  product({ id: 'p-dark-choco', name: '다크초콜릿 85%', brand: TYPE_EXAMPLE_BRAND, category: 'snack', rawIngredients: '카카오매스, 카카오버터, 설탕', allergyStatement: '', sugarG: 4, transFatG: 0, fiberG: 4, sourceNote: TYPE_EXAMPLE }),
];

const MENU_SOURCE = '공개된 메뉴 구성을 바탕으로 한 추정치입니다. 알레르기가 있다면 매장에 확인하세요.';

type Scores = [dairy: number, sugar: number, carb: number, fat: number];
type Notes = [trap: string, tip: string, swap: string];

function menu(
  id: string, brandName: string, menuName: string, category: FranchiseCategory,
  [dairyScore, sugarScore, carbScore, fatScore]: Scores, dairyStatus: DairyStatus, notes?: Notes,
): FranchiseMenu {
  const synergy = dairyScore >= 15 && sugarScore >= 15 ? 15 : 0;
  return {
    id, brandName, menuName, category, dairyScore, sugarScore, carbScore, fatScore,
    totalScore: Math.min(100, dairyScore + sugarScore + carbScore + fatScore + synergy),
    dairyStatus,
    hiddenTrapNote: notes?.[0] ?? null,
    safeCustomTip: notes?.[1] ?? null,
    cleanSwapMenu: notes?.[2] ?? null,
    officialSourceNote: MENU_SOURCE,
  };
}

export const FRANCHISE_MENUS: readonly FranchiseMenu[] = [
  menu('m-sb-dolce', '스타벅스', '돌체라떼', 'cafe', [29, 35, 0, 0], 'contains', ['우유와 함께 연유 베이스의 돌체 시럽이 들어갑니다.', '우유를 두유로 바꿔도 돌체 시럽의 유제품은 남습니다. 시럽까지 빼달라고 요청하세요.', '아메리카노']),
  menu('m-sb-javachip', '스타벅스', '자바칩 프라푸치노', 'cafe', [29, 35, 0, 10], 'contains', ['우유, 휘핑크림, 초콜릿 칩에 유제품과 당이 겹칩니다.', '휘핑을 빼도 칩의 유제품은 남으므로 다른 음료를 고르는 편이 낫습니다.', '콜드브루']),
  menu('m-sb-vcc', '스타벅스', '바닐라 크림 콜드브루', 'cafe', [29, 20, 0, 0], 'contains', ['블랙커피처럼 보이지만 위에 올린 바닐라 크림이 유제품입니다.', '바닐라 크림과 시럽을 빼고 주문하세요.', '콜드브루']),
  menu('m-sb-americano', '스타벅스', '아메리카노', 'cafe', [0, 0, 0, 0], 'none'),
  menu('m-mega-cube', '메가MGC커피', '큐브라떼', 'cafe', [29, 28, 0, 0], 'contains', ['커피 큐브가 녹으며 우유와 연유의 단맛이 함께 늘어납니다.', '연유를 빼고 우유 대체 가능 여부를 확인하세요.', '아메리카노']),
  menu('m-mega-vanilla', '메가MGC커피', '바닐라라떼', 'cafe', [29, 28, 0, 10], 'contains', ['우유를 바꿔도 바닐라 파우더에 탈지분유가 들어 있을 수 있습니다.', '파우더 대신 시럽을 쓰는지 묻고, 파우더라면 빼달라고 하세요.', '아메리카노']),
  menu('m-mega-sweetpotato', '메가MGC커피', '고구마라떼', 'cafe', [29, 28, 14, 10], 'contains', ['오트 음료로 변경해도 고구마 파우더에 유제품이 남을 수 있습니다.', '오트 변경만 믿지 말고 파우더의 알레르기 표시를 확인하세요.', '무가당 티']),
  menu('m-mega-strawberry', '메가MGC커피', '딸기라떼', 'cafe', [29, 35, 0, 0], 'contains', ['우유에 당 절임 딸기 베이스가 더해집니다.', '우유를 빼고 딸기 베이스를 절반으로 줄여달라고 하세요.', '무가당 티']),
  menu('m-compose-condensed', '컴포즈커피', '연유라떼', 'cafe', [29, 35, 0, 0], 'contains', ['우유와 연유로 유제품이 이중으로 들어갑니다.', '연유와 우유를 빼고 블랙으로 주문하세요.', '아메리카노']),
  menu('m-compose-grain', '컴포즈커피', '곡물라떼', 'cafe', [29, 28, 14, 10], 'contains', ['건강해 보이지만 곡물 파우더에 당과 분유가 섞일 수 있습니다.', '파우더의 알레르기 표시를 확인하고 절반만 넣어달라고 하세요.', '무가당 티']),
  menu('m-compose-americano', '컴포즈커피', '아메리카노', 'cafe', [0, 0, 0, 0], 'none'),
  menu('m-gongcha-black', '공차', '블랙밀크티 + 펄', 'cafe', [29, 35, 20, 10], 'contains', ['밀크 파우더와 전분 펄, 당도가 한 잔에 겹칩니다.', '펄을 빼고 당도 0%로 주문하되, 밀크 파우더의 유제품은 남습니다.', '블랙티 당도 0%']),
  menu('m-bbq-golden', 'BBQ', '황금올리브치킨', 'chicken', [10, 0, 20, 10], 'unverified', ['배터와 염지 과정에 유제품 성분이 쓰일 수 있습니다.', '매장에 배터와 염지의 우유 성분을 묻고 튀김옷을 덜어내세요.', '오븐에 구운 치킨(우유 성분은 매장에 확인)']),
  menu('m-bhc-ppuring', 'BHC', '뿌링클', 'chicken', [29, 20, 20, 10], 'contains', ['치즈와 유청 성분 시즈닝이 튀김 전체에 묻어 있습니다.', '시즈닝과 뿌링뿌링 소스를 제외할 수 없다면 다른 메뉴를 고르세요.', '오븐에 구운 치킨(우유 성분은 매장에 확인)']),
  menu('m-goobne-original', '굽네치킨', '오리지널', 'chicken', [0, 0, 0, 0], 'unverified'),
  menu('m-kyochon-honey', '교촌치킨', '허니콤보', 'chicken', [0, 28, 20, 10], 'unverified', ['꿀과 당류 소스가 얇은 튀김옷에 배어 당 부하가 큽니다.', '소스를 덜 바르거나 따로 달라고 요청하세요.', '오븐에 구운 치킨(우유 성분은 매장에 확인)']),
  menu('m-yupdduk-original', '동대문엽기떡볶이', '오리지널', 'bunsik', [13, 28, 20, 0], 'contains', ['떡과 당류 소스가 겹치고 기본 토핑의 치즈가 유제품입니다.', '치즈 토핑을 빼고 떡 대신 채소를 늘려달라고 하세요.', '떡을 줄인 오리지널(치즈 제외)']),
  menu('m-yupdduk-rose', '동대문엽기떡볶이', '로제떡볶이', 'bunsik', [29, 28, 20, 10], 'contains', ['로제 소스의 크림과 분유 성분이 당과 함께 들어갑니다.', '로제 대신 오리지널을 고르고 치즈 토핑을 빼세요.', '오리지널(치즈 제외)']),
  menu('m-myungrang-hotdog', '명랑핫도그', '명랑핫도그', 'bunsik', [10, 20, 20, 10], 'unverified', ['반죽 믹스와 소시지에 유제품이 들어갈 수 있고 겉에 설탕을 묻힙니다.', '설탕을 빼고 반죽과 소시지의 우유 성분을 확인하세요.', '구운계란']),
  menu('m-isaac-toast', '이삭토스트', '햄치즈토스트', 'bunsik', [29, 20, 20, 15], 'contains', ['치즈 외에 식빵과 마가린에도 유제품이 들어갈 수 있습니다.', '치즈와 소스를 빼더라도 식빵의 우유 성분을 확인하세요.', '구운계란과 샐러드']),
  menu('m-pb-salt', '파리바게뜨', '소금빵', 'bakery', [13, 0, 20, 10], 'contains', ['담백해 보이지만 반죽과 속에 버터가 많이 들어갑니다.', '버터를 뺄 수 없으므로 버터 없는 식사빵을 고르세요.', '호밀빵']),
  menu('m-pb-cream-redbean', '파리바게뜨', '생크림단팥빵', 'bakery', [29, 28, 20, 10], 'contains', ['생크림과 단팥으로 유제품과 당이 겹칩니다.', '반만 먹고 무가당 음료와 함께 드세요.', '호밀빵']),
  menu('m-pb-rye', '파리바게뜨', '호밀빵', 'bakery', [0, 4, 14, 0], 'unverified'),
  menu('m-tlj-redbean', '뚜레쥬르', '단팥빵', 'bakery', [22, 28, 20, 10], 'unverified', ['크림이 없어도 빵 반죽에 우유와 버터가 들어갈 수 있습니다.', '매장의 알레르기 표시에서 우유를 확인하세요.', '호밀빵']),
];
