/**
 * 처음 24개 뒤에 더한 프랜차이즈 메뉴(2026-12-23).
 *
 * 넣은 기준
 * - 그 브랜드의 대표 메뉴이거나, 커피 체인의 아메리카노·카페라떼처럼 어느 매장에나 있는 메뉴만 넣었다.
 *   있는지 애매하거나, 한정·단종 가능성이 크거나, 정확한 이름이 불확실한 메뉴는 넣지 않았다.
 * - 분류는 cafe, chicken, bunsik, bakery만 쓴다(DB의 CHECK 제약). 버거·피자는 typeExamples.ts에 브랜드 없이 넣었다.
 *
 * 점수
 * - seedHelpers.ts의 MENU_SCALE 눈금만 쓴다. 같은 종류는 브랜드가 달라도 아래 KIND의 같은 점수를 준다.
 * - 우유 판정은 엄격한 쪽으로 한다. 우유·크림·치즈·버터가 분명하면 contains, 조금이라도 모르면 unverified,
 *   none은 아메리카노·콜드브루·에스프레소처럼 물과 원두뿐인 메뉴에만 쓴다.
 * - 총점이 25를 넘거나 함정 설명이 있으면 함정, 주문 팁, 대신 고를 메뉴를 모두 적는다(테스트).
 *   대신 고를 메뉴가 우유 확인이 안 된 것이면 "우유 성분은 매장에 확인"을 붙인다.
 *
 * 처음 24개와 다른 점(그 값은 바꾸지 않았다)
 * - 메가MGC커피 바닐라라떼는 파우더를 써서 지방 10이다. 시럽을 쓰는 다른 브랜드의 바닐라라떼는 SWEET_LATTE(지방 0)로 둔다.
 * - 교촌치킨 허니콤보는 유제품 0이지만, 튀김옷의 우유 성분은 알려져 있지 않으므로 새로 넣은 튀김 치킨은 모두 10(불확실)이다.
 */

import type { DairyStatus, FranchiseCategory, FranchiseMenu } from '../types/domain.ts';
import { menu, type Notes, type Scores } from './seedHelpers.ts';

interface Kind { scores: Scores; status: DairyStatus; notes?: Notes }

const CHECK = '(우유 성분은 매장에 확인)';

/** 메뉴 종류별 점수와 안내. 같은 종류는 같은 점수를 쓴다. */
const KIND = {
  // ── 카페 ──
  /** 물과 원두뿐인 커피 */
  black: { scores: [0, 0, 0, 0], status: 'none' },
  /** 시럽 없는 우유 커피(카페라떼, 카푸치노). 우유의 유당은 더한 당이 아니므로 당 0 */
  latte: { scores: [29, 0, 0, 0], status: 'contains', notes: ['시럽이 없어도 우유가 주재료입니다.', '우유를 두유나 오트 음료로 바꿀 수 있는지 물어보세요. 같은 기구를 쓰므로 우유가 조금 섞일 수 있습니다.', '아메리카노'] },
  /** 우유에 시럽·소스·단 파우더를 더한 음료 */
  sweetLatte: { scores: [29, 28, 0, 0], status: 'contains', notes: ['우유에 시럽이나 소스의 당이 더해집니다.', '시럽이나 소스를 빼거나 절반으로 줄이고, 우유를 바꿀 수 있는지 물어보세요.', '아메리카노'] },
  /** 연유·화이트초콜릿처럼 아주 단 재료가 더해진 우유 음료 */
  verySweetLatte: { scores: [29, 35, 0, 0], status: 'contains', notes: ['우유에 연유나 단 소스가 더해져 유제품과 당이 함께 많습니다.', '소스를 빼면 맛이 크게 달라지므로 다른 음료를 고르는 편이 낫습니다.', '아메리카노'] },
  /** 얼음과 갈아 만든 우유 음료 */
  blended: { scores: [29, 35, 0, 0], status: 'contains', notes: ['얼음과 함께 갈아 우유와 시럽이 한 잔에 많이 들어갑니다.', '작은 크기로 고르고 시럽을 줄여 달라고 하세요.', '콜드브루'] },
  /** 밀크티(펄 없음) */
  milkTea: { scores: [29, 28, 0, 0], status: 'contains', notes: ['차 음료처럼 보이지만 우유나 밀크 파우더와 당이 들어갑니다.', '당도를 0%로 낮추고, 밀크 없이 차만 주문할 수 있는지 물어보세요.', '블랙티 당도 0%'] },
  /** 단 파우더로 만드는 우유 음료(고구마·곡물·타로) */
  powderLatte: { scores: [29, 28, 14, 10], status: 'contains', notes: ['단 파우더에 당과 분유가 섞일 수 있고 우유가 더해집니다.', '파우더의 알레르기 표시를 확인하고 절반만 넣어 달라고 하세요.', '블랙티 당도 0%'] },
  /** 과일청·꿀 시럽을 넣은 차 */
  sweetTea: { scores: [0, 28, 0, 0], status: 'unverified', notes: ['차 음료지만 과일청이나 꿀 시럽의 당이 많습니다.', '청이나 시럽을 절반만 넣어 달라고 하세요. 시럽의 원재료는 매장에 확인하세요.', '무가당 티'] },
  /** 꿀을 더한 아메리카노 */
  honeyCoffee: { scores: [0, 20, 0, 0], status: 'unverified' },
  /** 원두 외에 차 추출물을 더한 커피. 더한 재료의 구성을 몰라 none으로 두지 않는다 */
  blendCoffee: { scores: [0, 0, 0, 0], status: 'unverified' },
  /** 달게 만든 커피. 크림이나 우유 성분이 들어가는지 알려져 있지 않다 */
  sweetCoffee: { scores: [10, 28, 0, 0], status: 'unverified', notes: ['달게 만든 커피로, 크림이나 우유 성분이 들어가는지 알려져 있지 않습니다.', '매장에 우유와 크림 성분을 묻고, 단맛을 줄일 수 있는지 확인하세요.', '아메리카노'] },
  /** 생크림 케이크 */
  creamCake: { scores: [29, 35, 20, 10], status: 'contains', notes: ['생크림과 단 시트로 유제품, 당, 밀가루가 한 번에 들어갑니다.', '나눠 먹고 무가당 음료와 함께 드세요.', '무가당 티'] },
  /** 마요네즈 샐러드를 넣은 빵 */
  saladBread: { scores: [10, 10, 20, 0], status: 'unverified', notes: ['빵 반죽과 샐러드 소스에 우유나 버터가 들어갈 수 있습니다.', '빵과 소스의 우유 성분을 매장에 확인하세요.', `구운계란${CHECK}`] },

  // ── 치킨 ──
  /** 튀김옷을 입혀 튀긴 치킨(소스 없음) */
  fried: { scores: [10, 0, 20, 10], status: 'unverified', notes: ['배터와 염지 과정에 유제품 성분이 쓰일 수 있습니다.', '매장에 배터와 염지의 우유 성분을 묻고 튀김옷을 덜어내세요.', `오븐에 구운 치킨${CHECK}`] },
  /** 간장·마늘처럼 짭짤하고 단 소스를 입힌 튀김 치킨 */
  savorySauce: { scores: [10, 20, 20, 10], status: 'unverified', notes: ['튀김옷에 달고 짠 소스가 배어 당이 더해지고, 배터의 우유 성분은 알려져 있지 않습니다.', '소스를 따로 달라고 하고 배터의 우유 성분을 물어보세요.', `오븐에 구운 치킨${CHECK}`] },
  /** 물엿·설탕·꿀이 많은 단 소스를 입힌 튀김 치킨 */
  sweetSauce: { scores: [10, 28, 20, 10], status: 'unverified', notes: ['물엿, 설탕, 꿀처럼 단 소스가 튀김 전체에 묻어 있습니다.', '소스를 따로 달라고 해 덜 찍어 드세요. 배터의 우유 성분은 매장에 확인하세요.', `오븐에 구운 치킨${CHECK}`] },
  /** 치즈 시즈닝을 뿌린 튀김 치킨 */
  cheeseSeasoning: { scores: [29, 20, 20, 10], status: 'contains', notes: ['치즈와 유청 성분 시즈닝이 튀김 전체에 묻어 있습니다.', '시즈닝을 뺄 수 없다면 다른 메뉴를 고르세요.', `오븐에 구운 치킨${CHECK}`] },
  /** 치즈를 넣고 튀긴 사이드 */
  cheeseBall: { scores: [29, 20, 20, 10], status: 'contains', notes: ['속의 치즈와 겉의 시즈닝에 유제품이 들어가고, 반죽을 기름에 튀깁니다.', '나눠 먹는 양을 줄이거나 다른 사이드를 고르세요.', `오븐에 구운 치킨${CHECK}`] },
  /** 오븐에 굽고 바삭한 옷을 입힌 치킨 */
  ovenCrumb: { scores: [10, 0, 20, 0], status: 'unverified', notes: ['오븐에 굽지만 겉의 바삭한 옷에 밀가루가 들어가고, 우유 성분은 알려져 있지 않습니다.', '옷의 우유 성분을 매장에 물어보세요.', `오리지널${CHECK}`] },
  /** 오븐이나 그릴에 굽고 단 소스를 바른 치킨 */
  ovenSauce: { scores: [0, 20, 0, 0], status: 'unverified' },

  // ── 분식 ──
  /** 치즈 없는 떡볶이 */
  tteokbokki: { scores: [0, 28, 20, 0], status: 'unverified', notes: ['떡에 설탕과 물엿이 많은 소스가 더해집니다.', '떡 대신 어묵이나 채소를 늘려 달라고 하세요. 소스의 우유 성분은 매장에 확인하세요.', `순대${CHECK}`] },
  /** 치즈를 올린 떡볶이 */
  cheeseTteokbokki: { scores: [13, 28, 20, 0], status: 'contains', notes: ['떡과 단 소스에 치즈가 더해집니다.', '치즈를 빼고 떡 대신 채소를 늘려 달라고 하세요.', `떡볶이(치즈 제외, 우유 성분은 매장에 확인)`] },
  /** 단 비빔 소스의 밀면 */
  sweetNoodle: { scores: [0, 28, 20, 0], status: 'unverified', notes: ['밀가루 면에 설탕과 물엿이 많은 비빔 소스가 더해집니다.', '소스를 절반만 넣어 달라고 하세요. 소스의 우유 성분은 매장에 확인하세요.', `김밥${CHECK}`] },
  /** 라면 사리를 넣은 떡볶이 */
  rabokki: { scores: [10, 28, 20, 10], status: 'unverified', notes: ['떡과 튀긴 라면 사리에 단 소스가 더해지고, 라면 스프에 우유 성분이 들어갈 수 있습니다.', '사리를 줄이고 스프와 소스의 우유 성분을 매장에 물어보세요.', `김밥${CHECK}`] },
  /** 치즈 없는 김밥 */
  kimbap: { scores: [0, 0, 20, 0], status: 'unverified' },
  /** 치즈를 넣은 김밥 */
  cheeseKimbap: { scores: [13, 0, 20, 0], status: 'contains', notes: ['김밥 속의 치즈가 유제품입니다.', '치즈를 빼 달라고 하세요.', `김밥${CHECK}`] },
  /** 튀김옷을 입혀 튀긴 분식 */
  friedSnack: { scores: [10, 0, 20, 10], status: 'unverified', notes: ['튀김옷을 입혀 기름에 튀기며, 튀김옷의 우유 성분은 알려져 있지 않습니다.', '튀김옷의 우유 성분을 매장에 물어보세요.', `순대${CHECK}`] },
  /** 당면을 넣은 순대 */
  sundae: { scores: [0, 0, 14, 0], status: 'unverified' },

  // ── 베이커리·디저트 ──
  /** 튀긴 반죽에 설탕을 입힌 도넛. 반죽의 우유 성분은 매장마다 확인이 필요하다 */
  donut: { scores: [10, 28, 20, 10], status: 'unverified', notes: ['반죽에 우유나 버터가 들어갈 수 있고, 튀긴 반죽에 설탕을 입힙니다.', '매장의 알레르기 표시에서 우유를 확인하세요.', '아메리카노'] },
  /** 크림을 채운 도넛 */
  creamDonut: { scores: [29, 28, 20, 10], status: 'contains', notes: ['속의 크림에 우유가 들어가고, 튀긴 반죽에 당이 더해집니다.', '크림이 든 도넛 대신 다른 메뉴를 고르세요.', '아메리카노'] },
  /** 우유와 유크림이 주재료인 아이스크림 */
  iceCream: { scores: [29, 35, 0, 0], status: 'contains', notes: ['우유와 유크림이 주재료이고 당이 많습니다.', '가장 작은 크기 한 가지 맛으로 줄이세요.', '아메리카노'] },
  /** 샤베트. 국내 기준상 유고형분이 들어간다 */
  sherbet: { scores: [22, 35, 0, 0], status: 'contains', notes: ['과일 맛이라 우유가 없어 보이지만 샤베트에도 우유 성분이 들어갑니다.', '알레르기 표시를 확인하고 가장 작은 크기로 줄이세요.', '아메리카노'] },
} satisfies Record<string, Kind>;

type KindName = keyof typeof KIND;
const m = (id: string, brand: string, name: string, category: FranchiseCategory, kind: KindName): FranchiseMenu => {
  const { scores, status, notes } = KIND[kind] as Kind;
  return menu(id, brand, name, category, scores, status, notes);
};

export const MORE_MENUS: readonly FranchiseMenu[] = [
  // ── 카페 ──
  m('m-sb-latte', '스타벅스', '카페 라떼', 'cafe', 'latte'),
  m('m-sb-cappuccino', '스타벅스', '카푸치노', 'cafe', 'latte'),
  m('m-sb-espresso', '스타벅스', '에스프레소', 'cafe', 'black'),
  m('m-sb-coldbrew', '스타벅스', '콜드 브루', 'cafe', 'black'),
  m('m-sb-caramel', '스타벅스', '카라멜 마키아또', 'cafe', 'sweetLatte'),
  m('m-sb-mocha', '스타벅스', '카페 모카', 'cafe', 'sweetLatte'),
  m('m-sb-matcha', '스타벅스', '제주 유기농 말차로 만든 라떼', 'cafe', 'sweetLatte'),
  m('m-sb-white-mocha', '스타벅스', '화이트 초콜릿 모카', 'cafe', 'verySweetLatte'),
  m('m-sb-dolce-coldbrew', '스타벅스', '돌체 콜드 브루', 'cafe', 'verySweetLatte'),
  m('m-sb-grapefruit-tea', '스타벅스', '자몽 허니 블랙 티', 'cafe', 'sweetTea'),
  m('m-sb-yuja-tea', '스타벅스', '유자 민트 티', 'cafe', 'sweetTea'),
  m('m-twosome-americano', '투썸플레이스', '아메리카노', 'cafe', 'black'),
  m('m-twosome-latte', '투썸플레이스', '카페라떼', 'cafe', 'latte'),
  m('m-twosome-cappuccino', '투썸플레이스', '카푸치노', 'cafe', 'latte'),
  m('m-twosome-strawberry-cake', '투썸플레이스', '스트로베리 초콜릿 생크림', 'cafe', 'creamCake'),
  m('m-twosome-icebox', '투썸플레이스', '떠먹는 아이스박스', 'cafe', 'creamCake'),
  m('m-ediya-americano', '이디야커피', '아메리카노', 'cafe', 'black'),
  m('m-ediya-latte', '이디야커피', '카페라떼', 'cafe', 'latte'),
  m('m-ediya-cappuccino', '이디야커피', '카푸치노', 'cafe', 'latte'),
  m('m-ediya-vanilla', '이디야커피', '바닐라라떼', 'cafe', 'sweetLatte'),
  m('m-ediya-mocha', '이디야커피', '카페모카', 'cafe', 'sweetLatte'),
  m('m-ediya-toffeenut', '이디야커피', '토피넛라떼', 'cafe', 'sweetLatte'),
  m('m-mega-americano', '메가MGC커피', '아메리카노', 'cafe', 'black'),
  m('m-mega-megaricano', '메가MGC커피', '메가리카노', 'cafe', 'black'),
  m('m-mega-latte', '메가MGC커피', '카페라떼', 'cafe', 'latte'),
  m('m-mega-honey-americano', '메가MGC커피', '꿀아메리카노', 'cafe', 'honeyCoffee'),
  m('m-mega-hutgae', '메가MGC커피', '헛개리카노', 'cafe', 'blendCoffee'),
  m('m-mega-greentea', '메가MGC커피', '녹차라떼', 'cafe', 'sweetLatte'),
  m('m-mega-choco', '메가MGC커피', '초코라떼', 'cafe', 'sweetLatte'),
  m('m-compose-latte', '컴포즈커피', '카페라떼', 'cafe', 'latte'),
  m('m-compose-cappuccino', '컴포즈커피', '카푸치노', 'cafe', 'latte'),
  m('m-compose-vanilla', '컴포즈커피', '바닐라라떼', 'cafe', 'sweetLatte'),
  m('m-compose-greentea', '컴포즈커피', '녹차라떼', 'cafe', 'sweetLatte'),
  m('m-paik-wonjo', '빽다방', '원조커피', 'cafe', 'sweetCoffee'),
  m('m-paik-latte', '빽다방', '카페라떼', 'cafe', 'latte'),
  m('m-paik-ppaekscino', '빽다방', '빽스치노', 'cafe', 'blended'),
  m('m-paik-salad-bread', '빽다방', '사라다빵', 'cafe', 'saladBread'),
  m('m-gongcha-taro', '공차', '타로 밀크티', 'cafe', 'powderLatte'),
  m('m-gongcha-earlgrey', '공차', '얼그레이 밀크티', 'cafe', 'milkTea'),
  m('m-hollys-americano', '할리스', '아메리카노', 'cafe', 'black'),
  m('m-hollys-latte', '할리스', '카페라떼', 'cafe', 'latte'),
  m('m-hollys-mocha', '할리스', '카페모카', 'cafe', 'sweetLatte'),
  m('m-hollys-vanilla-delight', '할리스', '바닐라 딜라이트', 'cafe', 'sweetLatte'),
  m('m-paulbassett-lungo', '폴바셋', '룽고', 'cafe', 'black'),
  m('m-paulbassett-latte', '폴바셋', '카페 라떼', 'cafe', 'latte'),
  m('m-coffeebean-americano', '커피빈', '아메리카노', 'cafe', 'black'),
  m('m-coffeebean-latte', '커피빈', '카페 라떼', 'cafe', 'latte'),
  m('m-coffeebean-cappuccino', '커피빈', '카푸치노', 'cafe', 'latte'),

  // ── 치킨 ──
  m('m-bbq-drumstick', 'BBQ', '황금올리브 닭다리', 'chicken', 'fried'),
  m('m-bbq-jamaica', 'BBQ', '자메이카 통다리 구이', 'chicken', 'ovenSauce'),
  m('m-bhc-fried', 'BHC', '해바라기 후라이드', 'chicken', 'fried'),
  m('m-bhc-macho', 'BHC', '맛초킹', 'chicken', 'savorySauce'),
  m('m-bhc-goldking', 'BHC', '골드킹', 'chicken', 'sweetSauce'),
  m('m-bhc-cheeseball', 'BHC', '뿌링치즈볼', 'chicken', 'cheeseBall'),
  m('m-kyochon-original', '교촌치킨', '교촌오리지널', 'chicken', 'savorySauce'),
  m('m-kyochon-red', '교촌치킨', '레드콤보', 'chicken', 'savorySauce'),
  m('m-goobne-gochu', '굽네치킨', '고추바사삭', 'chicken', 'ovenCrumb'),
  m('m-goobne-volcano', '굽네치킨', '볼케이노', 'chicken', 'ovenSauce'),
  m('m-goobne-galbi', '굽네치킨', '갈비천왕', 'chicken', 'ovenSauce'),
  m('m-nene-snowing', '네네치킨', '스노윙치즈', 'chicken', 'cheeseSeasoning'),
  m('m-nene-oriental', '네네치킨', '오리엔탈파닭', 'chicken', 'savorySauce'),
  m('m-cheogajip-supreme', '처갓집양념치킨', '슈프림양념치킨', 'chicken', 'sweetSauce'),
  m('m-pelicana-yangnyeom', '페리카나', '양념치킨', 'chicken', 'sweetSauce'),
  m('m-pelicana-fried', '페리카나', '후라이드치킨', 'chicken', 'fried'),
  m('m-puradak-alio', '푸라닭', '블랙알리오', 'chicken', 'savorySauce'),
  m('m-puradak-gochumayo', '푸라닭', '고추마요', 'chicken', 'savorySauce'),

  // ── 분식 ──
  m('m-yupdduk-jumeok', '동대문엽기떡볶이', '주먹김밥', 'bunsik', 'kimbap'),
  m('m-sinjeon-tteokbokki', '신전떡볶이', '떡볶이', 'bunsik', 'tteokbokki'),
  m('m-sinjeon-cheese', '신전떡볶이', '치즈떡볶이', 'bunsik', 'cheeseTteokbokki'),
  m('m-sinjeon-gimmari', '신전떡볶이', '김말이', 'bunsik', 'friedSnack'),
  m('m-jaws-tteokbokki', '죠스떡볶이', '죠스떡볶이', 'bunsik', 'tteokbokki'),
  m('m-jaws-sundae', '죠스떡볶이', '순대', 'bunsik', 'sundae'),
  m('m-kimgane-kimbap', '김가네', '김가네김밥', 'bunsik', 'kimbap'),
  m('m-kimgane-tuna', '김가네', '참치김밥', 'bunsik', 'kimbap'),
  m('m-kimgane-cheese', '김가네', '치즈김밥', 'bunsik', 'cheeseKimbap'),
  m('m-kimgane-rabokki', '김가네', '라볶이', 'bunsik', 'rabokki'),
  m('m-kimgane-jjolmyeon', '김가네', '쫄면', 'bunsik', 'sweetNoodle'),

  // ── 베이커리·디저트 ──
  m('m-dunkin-glazed', '던킨', '글레이즈드', 'bakery', 'donut'),
  m('m-dunkin-oldfashioned', '던킨', '올드 훼션드', 'bakery', 'donut'),
  m('m-dunkin-boston', '던킨', '보스턴 크림', 'bakery', 'creamDonut'),
  m('m-dunkin-bavarian', '던킨', '바바리안 크림', 'bakery', 'creamDonut'),
  m('m-krispy-original', '크리스피크림도넛', '오리지널 글레이즈드', 'bakery', 'donut'),
  m('m-br-alien', '배스킨라빈스', '엄마는 외계인', 'bakery', 'iceCream'),
  m('m-br-mintchoco', '배스킨라빈스', '민트 초콜릿 칩', 'bakery', 'iceCream'),
  m('m-br-almond-bonbon', '배스킨라빈스', '아몬드 봉봉', 'bakery', 'iceCream'),
  m('m-br-ny-cheesecake', '배스킨라빈스', '뉴욕 치즈케이크', 'bakery', 'iceCream'),
  m('m-br-cherry', '배스킨라빈스', '체리쥬빌레', 'bakery', 'iceCream'),
  m('m-br-gone-wind', '배스킨라빈스', '바람과 함께 사라지다', 'bakery', 'iceCream'),
  m('m-br-strawberry', '배스킨라빈스', '베리베리 스트로베리', 'bakery', 'iceCream'),
  m('m-br-greentea', '배스킨라빈스', '그린티', 'bakery', 'iceCream'),
  m('m-br-cookies-cream', '배스킨라빈스', '쿠키 앤 크림', 'bakery', 'iceCream'),
  m('m-br-shooting-star', '배스킨라빈스', '슈팅스타', 'bakery', 'iceCream'),
  m('m-br-pistachio', '배스킨라빈스', '피스타치오 아몬드', 'bakery', 'iceCream'),
  m('m-br-rainbow', '배스킨라빈스', '레인보우 샤베트', 'bakery', 'sherbet'),
];
