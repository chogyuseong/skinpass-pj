/**
 * 바코드가 있는 실제 상품(2026-12-23 추가). 근거는 Open Food Facts의 공식 일괄 배포 파일(ODbL, world.openfoodfacts.org/data)이다.
 *
 * 고른 기준
 * - 바코드의 검증 숫자가 맞고, 한글 원재료명이 끝까지 읽히는 상품만 사람이 읽듯 하나씩 골랐다.
 *   이 자료의 한국 상품 약 14,600개 중 한글 원재료가 있는 것은 100개 안팎이다. 글자가 깨졌거나, 순서가 뒤섞였거나,
 *   이름과 원재료가 맞지 않는 것은 뺐다. 우유를 놓칠 수 있기 때문이다.
 * - 원산지 표기와 첨가물의 하위 원료는 줄였고, 사진 판독으로 생긴 명백한 오타만 고쳤다. 우유와 관계있는 말은 줄이지 않았다.
 * - 알레르기 표시와 교차오염 문구는 자료에 있을 때만 적었다. 비어 있다고 우유가 없다는 뜻이 아니다(판정은 "확인되지 않음").
 * - 당류·트랜스지방은 자료의 100g당 값을 한 개(한 봉지·한 병) 기준으로 바꿀 수 있을 때만 적었다. 아니면 비워 둔다.
 * - 당이 많은데 당류 수치가 없어 "부담 낮음"으로 나오는 상품(양갱 등)은 뺐다.
 * - 자료에 한글 이름이 없는 상품은 포장지 글과 영문 이름을 옮겨 적었다.
 * 더할 때는 별칭(OFF_ALIASES)도 한 줄 더한다.
 */

import type { Product } from '../types/domain.ts';
import { product, type Seed } from './seedHelpers.ts';

const OFF_LABEL = '바코드, 원재료, 영양 정보는 이용자 참여 자료인 Open Food Facts(ODbL)를 옮긴 것으로, 일부 표기를 줄이거나 바로잡았습니다. 포장지를 확인하세요.';

const off = (seed: Seed & { barcode: string }): Product => product({ sourceNote: OFF_LABEL, updatedAt: '2026-12-23', ...seed });

export const OFF_PRODUCTS: readonly Product[] = [
  off({ id: 'p-spam', barcode: '8801007029658', name: '스팸 200g', brand: 'CJ제일제당', category: 'meat', rawIngredients: '돼지고기 93.35%, 정제수, 정제소금, 백설탕, 혼합제제(폴리인산나트륨, 피로인산나트륨, 메타인산나트륨), 카라기난, 비타민C, 아질산나트륨(발색제)', allergyStatement: '', sugarG: 2, transFatG: 0 }),
  off({ id: 'p-homerunball-melon', barcode: '8801019319532', name: '홈런볼 메론우유맛', brand: '해태제과', category: 'snack', rawIngredients: '식물성크림[혼합식용유(채종유), 설탕, 혼합분유(탈지분유, 탈염유청분말, 유당), 유당, 전지분유, 멜론과즙분말(덱스트린, 멜론과즙고형분)], 전란액, 마가린(팜유, 정제수, 우지, 해바라기스테아린유, 유화제), 밀가루, 난백액, 전분가공품, 기타가공품, 유화제, 정제소금, 팽창제, 향료, 비타민B2', allergyStatement: '우유, 계란, 밀, 대두, 쇠고기 함유', sugarG: 6, cleanAlternativeIds: ['p-almond'] }),
  off({ id: 'p-vegemil-blackbean', barcode: '8801033784491', name: '베지밀 검은콩 두유 고칼슘', brand: '정식품', category: 'plant-milk', rawIngredients: '원액두유 84%(대두), 검은콩추출액 6%, 설탕, 올리고당, 정제수, 혼합제제(탄산칼슘, 아라비아검), 누룽지분말, 옥배유, 검은참깨페이스트, 구연산나트륨, 정제소금, 검은쌀농축액, 글리세린지방산에스테르, 영양강화제, 혼합제제(비타민D3, 비타민E), 당시럽류, 향료', allergyStatement: '대두 함유' }),
  off({ id: 'p-oreo-os', barcode: '8801037065626', name: '오레오 오즈', brand: '포스트', category: 'cereal', rawIngredients: '옥수수가루, 설탕, 쿠키분말 6.8%[밀가루, 설탕, 식물성유지(팜유류), 코코아분말, 물엿, 레시틴], 마시멜로(설탕, 변성전분, 물엿, 포도당, 젤라틴), 코코아분말, 바닐라향크런치, 식물성경화유지, 혼합삼곡(현미가루, 보리가루, 귀리가루), 물엿, 합성향료(바닐라크림향, 초콜릿향), 혼합제제(제삼인산칼슘, 탄산칼슘), 정제소금, 비타민C, 피로인산제이철, 산화아연', allergyStatement: '', cleanAlternativeIds: ['p-almond'] }),
  off({ id: 'p-mini-ppusyeo-bbq', barcode: '8801045525136', name: '미니뿌셔 바베큐맛', brand: '오뚜기', category: 'snack', rawIngredients: '소맥분, 팜유, 쌀가루, 고올레산해바라기유, 알파옥수수분말, 정제소금, 양파엑기스, 난각분말, 면류첨가알칼리제(산도조절제), 양조간장, 비타민B2, 녹차풍미유, 바베큐맛양념분말, 숯불시즈닝분말, 설탕, 간장분말, 식물성유지, 효소처리스테비아, 영양강화제', allergyStatement: '밀, 대두, 계란, 우유, 쇠고기, 돼지고기, 닭고기, 조개류(굴, 홍합 포함) 함유', transFatG: 0, cleanAlternativeIds: ['p-almond'] }),
  off({ id: 'p-delmonte-apple', barcode: '8801056020026', name: '델몬트 사과맛 혼합음료 240ml', brand: '롯데칠성음료', category: 'beverage', rawIngredients: '정제수, 기타과당, 사과청징농축액 0.7%, 구연산, 합성향료(사과향), 구연산삼나트륨, 비타민C, 감미료(수크랄로스, 아세설팜칼륨)', allergyStatement: '', crossContaminationText: '우유, 메밀, 땅콩, 대두, 밀, 복숭아, 토마토, 아황산류, 호두, 잣 혼입 가능', sugarG: 15, transFatG: 0 }),
  off({ id: 'p-milkis-zero', barcode: '8801056229818', name: '밀키스 제로 500ml', brand: '롯데칠성음료', category: 'beverage', rawIngredients: '정제수, 알룰로스, 이산화탄소, 혼합분유(탈지분유, 유청분말), 구연산, 향료제제(주정, 프로필렌글리콜, 트리아세틴, 정제수, 바닐린, 젖산, 오렌지오일), 합성향료(요구르트향), 혼합제제(정제수, 전지분유, 유크림, 합성향료, 효소, 잔탄검), 대두다당류, 수크랄로스(감미료), 아세설팜칼륨(감미료)', allergyStatement: '', cleanAlternativeIds: ['p-trevi'] }),
  off({ id: 'p-pepsi-zero-lime', barcode: '8801056241506', name: '펩시 제로슈거 라임향 355ml', brand: '롯데칠성음료', category: 'beverage', rawIngredients: '정제수, 이산화탄소, 카라멜색소, 프로필렌글리콜, 구연산, 구연산삼나트륨, 인산, 아스파탐(감미료, 페닐알라닌 함유), 아세설팜칼륨(감미료), 수크랄로스(감미료), 합성향료(라임향, 콜라향), 중쇄중성지방', allergyStatement: '', sugarG: 0 }),
  off({ id: 'p-pepsi-250', barcode: '8801056610012', name: '펩시콜라 250ml', brand: '롯데칠성음료', category: 'beverage', rawIngredients: '정제수, 액상과당, 백설탕, 이산화탄소, 혼합제제(카라멜색소, 정제수, 카페인(향미증진제), 합성향료(콜라향), 프로필렌글리콜), 혼합제제(인산, 정제수, 카페인(향미증진제))', allergyStatement: '' }),
  off({ id: 'p-coca-cola-500', barcode: '8801094017606', name: '코카콜라 500ml', brand: '코카콜라', category: 'beverage', rawIngredients: '정제수, 당시럽, 설탕, 기타과당, 이산화탄소, 카라멜색소, 인산, 천연향료, 카페인(향미증진제)', allergyStatement: '', sugarG: 54 }),
  off({ id: 'p-cheetos-bbq', barcode: '8801062383986', name: '치토스 스모키 바베큐맛', brand: '롯데웰푸드', category: 'snack', rawIngredients: '옥수수, 식물성유지, 스모키바베큐맛씨즈닝(기타설탕, 정제소금, 덱스트린, 브라운카라멜씨즈닝, 감미료(수크랄로스)), 쌀, 곡류가공품', allergyStatement: '' }),
  off({ id: 'p-thedanbaek-choco', barcode: '8801104670876', name: '더단백 드링크 초코 250ml', brand: '빙그레', category: 'protein', rawIngredients: '정제수, 분리우유단백분말, 말토올리고당, 농축우유단백분말, 코코아분말, 알룰로오스, 결정섬유소, 셀룰로스검, 글리세린지방산에스테르, 카라기난, 구아검, 젤란검, 산도조절제, L-로이신, 향료, 수크랄로스(감미료), 아세설팜칼륨(감미료), 규소수지, 소르비탄에스테르', allergyStatement: '우유 함유', sugarG: 0.8, cleanAlternativeIds: ['p-chicken-sausage', 'p-baked-egg'] }),
  off({ id: 'p-binggrae-konjac-peach', barcode: '8801104946117', name: '곤약젤리 복숭아맛 130g', brand: '빙그레', category: 'snack', rawIngredients: '정제수, 에리스리톨 8%, 복숭아농축액, 곤약분말, 카라기난, 구연산삼나트륨, 로커스트콩검, 타라검, 잔탄검, 구연산, 젖산칼슘, 염화칼륨, 향료, 수크랄로스(감미료), 효소처리스테비아', allergyStatement: '복숭아 함유', sugarG: 1.3, transFatG: 0 }),
  off({ id: 'p-tofu-chip-potato', barcode: '8801114183892', name: '국산콩 두부칩 감자 40g', brand: '풀무원', category: 'snack', rawIngredients: '밀가루, 대두유, 순두부(대두, 글루코노-δ-락톤, 염화마그네슘), 설탕, 건조감자분말, 전란액, 알파콘씨, 구운소금, 전분가공품, 감자분말, 건조감자그릿츠, 기타가공품, 넛맥분말', allergyStatement: '밀, 대두, 알류 함유', crossContaminationText: '땅콩, 메밀, 호두, 토마토, 우유, 새우, 닭고기, 돼지고기, 쇠고기, 조개류(굴, 전복, 홍합 포함)를 사용한 제품과 같은 제조시설에서 제조', sugarG: 1, transFatG: 0 }),
  off({ id: 'p-starbucks-cup-latte', barcode: '8801115381518', name: '스타벅스 카페라떼 컵커피', brand: '스타벅스', category: 'coffee', rawIngredients: '원유 40%, 커피추출액 11.97%, 유크림, 설탕, 탈지분유, 커피파우더 0.16%, 탄산칼륨, 유화제, 카제인나트륨', allergyStatement: '우유 함유', cleanAlternativeIds: ['p-americano'] }),
  off({ id: 'p-orion-grape-gummi', barcode: '8801117339708', name: '포도 구미 젤리 66g', brand: '오리온', category: 'snack', rawIngredients: '물엿, 백설탕, 포도농축과즙, 젤라틴, 레몬농축과즙, 펙틴, 콜라겐, 산도조절제, 블랙캐롯농축액, 향료, 유크림, 기타식용유지가공품', allergyStatement: '우유, 돼지고기 함유', sugarG: 40, cleanAlternativeIds: ['p-almond'] }),
  off({ id: 'p-ohtte-fromage', barcode: '8801117536916', name: '오뜨 프로마즈', brand: '오리온', category: 'snack', rawIngredients: '전란액, 밀가루, 소프트오뜨크림, 식물성유지, 백설탕, 유당, 치즈코코넛분말, 난황액, 에멘탈치즈분말, 폴리글리시톨시럽, D-소르비톨액, 혼합제제(베이킹파우더), 블루치즈분말, 아몬드분말, 주정, 단호박농축액, 레몬과즙, 잔탄검, 타라검, 합성향료(치즈향, 와인향)', allergyStatement: '', cleanAlternativeIds: ['p-almond'] }),
  off({ id: 'p-lotte-bolognese', barcode: '8801118879418', name: '볼로네이즈 스파게티 220g', brand: '롯데웰푸드', category: 'noodle', rawIngredients: '스파게티면(듀럼밀세몰리나, 채종유, 혼합제제(젖산, 정제수, 젖산나트륨, 초산나트륨, 소금)), 볼로네이즈소스(정제수, 토마토페이스트, 소고기, 양파, 다이스드토마토, 소고기엑기스(소고기추출액, 덱스트린, 정제소금, 향미증진제, 글리신), 파마산치즈분말, 설탕, 버터, 변성전분, 마늘, 양송이통조림, 정제소금, 파슬리후레이크, 효모추출물, 파프리카추출색소, 흑후추분말)', allergyStatement: '대두, 밀, 우유, 토마토, 쇠고기 함유', sugarG: 7, cleanAlternativeIds: ['p-tofu-noodle'] }),
  off({ id: 'p-maeil-protein-soy', barcode: '8801121032145', name: '매일두유 고단백 190ml', brand: '매일유업', category: 'plant-milk', rawIngredients: '원액두유 93.5%(대두고형분 8% 이상), 알룰로오스, 분리대두단백, 식염, 영양강화제, 정제수, 향료', allergyStatement: '대두 함유', sugarG: 1.7 }),
  off({ id: 'p-maeil-soy-950', barcode: '8801121768457', name: '매일두유 99.9 플레인 950ml', brand: '매일유업', category: 'plant-milk', rawIngredients: '원액두유 99.9%(대두고형분 10% 이상), 식염', allergyStatement: '대두 함유' }),
  off({ id: 'p-dongwon-peach-yogurt', barcode: '8801155741877', name: '복숭아 마시는 요구르트 275ml', brand: '동원F&B', category: 'dairy', rawIngredients: '원유, 정제수, 복숭아시럽 12%(복숭아농축액, 합성향료(복숭아향), 구연산, 구연산삼나트륨, 유산균혼합분말), 탈지분유, 유크림, 유산균, 프로바이오틱스 유산균', allergyStatement: '우유, 복숭아 함유', sugarG: 21, cleanAlternativeIds: ['p-maeil-soy', 'p-type-almond-breeze'] }),
  off({ id: 'p-woongjin-gyeolmyeongja', barcode: '8801382145769', name: '결명자차 500ml', brand: '웅진식품', category: 'tea', rawIngredients: '결명자혼합추출액, 볶은 흑미, 정제수, L-아스코브산나트륨, 탄산수소나트륨', allergyStatement: '', sugarG: 0 }),
  off({ id: 'p-yonsei-vitamin', barcode: '8801753106320', name: '연세우유 비타민 플러스 180ml', brand: '연세유업', category: 'dairy', rawIngredients: '원유, 혼합제제(니코틴산아미드, 구연산철암모늄, 산화아연, 비타민E, 비타민B1염산염, 비타민D3)', allergyStatement: '', sugarG: 9, transFatG: 0, cleanAlternativeIds: ['p-maeil-soy', 'p-type-almond-breeze'] }),
  off({ id: 'p-nobrand-blackbean', barcode: '8801753106412', name: '고칼슘 검은콩 두유 190ml', brand: 'No Brand', category: 'plant-milk', rawIngredients: '원액두유 80%(대두), 정제수, 기타과당, 혼합제제(탄산칼슘, 아라비아검), 현미유, 검은콩추출액 0.5%, 정제소금, 글리세린지방산에스테르, 깨페이스트, 카라기난, 합성향료(바닐라향, 땅콩향), 비타민D3혼합제제(자당, 아라비아검, 옥수수전분, MCT유, 비타민D3, 비타민E, 이산화규소)', allergyStatement: '대두 함유', sugarG: 7 }),
  off({ id: 'p-mammos-tteokbokki', barcode: '8801906162241', name: '눈물나는 쌀떡볶이 스낵 160g', brand: '맘모스', category: 'snack', rawIngredients: '밀가루, 팜올레인유, 정백당, 물엿, 매운맛시즈닝(미분염, 혼합야채분말(양파, 양배추)), 쌀그릿츠 2.96%, 고추장, 파프리카추출색소, 폴리소르베이트, 함수결정포도당, 탄산수소암모늄, 정제소금, 탄산수소나트륨, 육두구파우더, 파슬리분말, 합성향료(크렉카향)', allergyStatement: '' }),
  off({ id: 'p-sajo-popcorn-butter', barcode: '8802010119008', name: '전자레인지용 팝콘 버터맛', brand: '사조대림', category: 'snack', rawIngredients: '옥수수 78.75%, 쇼트닝(가공유지(팜올레인에스테르화유, 팜스테아린에스테르화유, 야자에스테르화유), 대두유, 가공유지(팜경화유), 향료), 가공소금(정제소금, 비타민B2, 향료), 프리페어드에디블팻 1.7%(유지방(버터지) 89%), 향료(버터향), 혼합제제(가공유지, β-카로틴(착색료), 비타민E), 수크랄로스(감미료)', allergyStatement: '대두, 우유 함유', cleanAlternativeIds: ['p-almond'] }),
  off({ id: 'p-shilla-white-bread', barcode: '8807218001131', name: '아티장 화이트 브레드 1,020g', brand: '신라명과', category: 'bakery', rawIngredients: '빵용가루(밀가루, 활성글루텐), 정제수, 가공유크림(유크림, 카라기난), 설탕, 효모, 당류가공품, 버터, 마가린, 사양벌꿀, 가당연유, 가공소금, 곡류가공품, 복합조미식품(벌꿀), 혼합제제(초산나트륨, 푸마르산, 옥수수전분, 버터향), 합성향료(버터향), 유화제', allergyStatement: '우유, 대두, 밀 함유', crossContaminationText: '계란, 호두를 사용한 제품과 같은 제조시설에서 제조', transFatG: 0, cleanAlternativeIds: ['p-baked-egg'] }),
  off({ id: 'p-johncook-bratwurst', barcode: '8809013405947', name: '브랏부어스트 320g', brand: '존쿡델리미트', category: 'meat', rawIngredients: '돼지고기 92.31%, 정제수, 혼합제제(젖산나트륨, 이초산나트륨), 정제소금, 탈지분유, 기타엿, 겨자분말, 기타가공품, 혼합제제(폴리인산나트륨, 메타인산나트륨, 피로인산나트륨), 설탕, 흑후추분말, 복합조미식품, 과채가공품, 너트멕분말, 마늘분말, 파슬리분말, 백후추분말, 셀러리분말, 생강분말, 양파분말, 비타민C, 세이지분말, 돈장', allergyStatement: '', cleanAlternativeIds: ['p-chicken-sausage', 'p-baked-egg'] }),
  off({ id: 'p-orga-monaka-mugwort', barcode: '8809020307975', name: '현미 국산쑥 모나카 104g', brand: '올가홀푸드', category: 'snack', rawIngredients: '두류가공품(강낭콩), 설탕, 물엿, 찹쌀, 기타엿, 인진쑥농축액(인진쑥, 물엿), 찰옥수수전분, D-소비톨액(감미료), 사양벌꿀, 현미가루, 한천, 고형차, 혼합제제(정제수, 프로필렌글리콜, 홍화황색소, 치자청색소, 주정)', allergyStatement: '' }),
  off({ id: 'p-orga-monaka-sesame', barcode: '8809020308453', name: '현미 국산깨 모나카 104g', brand: '올가홀푸드', category: 'snack', rawIngredients: '두류가공품(강낭콩), 설탕, 물엿, 찹쌀, 기타엿, 찰옥수수전분, D-소비톨액(감미료), 검정볶음깨, 현미가루, 사양벌꿀, 코코아분말, 분말한천', allergyStatement: '' }),
  off({ id: 'p-orga-jeonbyeong', barcode: '8809123433885', name: '우리쌀 전병 흑임자 24g', brand: '올가홀푸드', category: 'snack', rawIngredients: '쌀가루 34.58%, 설탕, 정제수, 전란액, 버터, 흑임자 1.82%, 물엿, 탄산수소암모늄, 탄산수소나트륨, 정제소금, 레시틴', allergyStatement: '달걀, 우유, 대두, 밀 함유', sugarG: 12, transFatG: 0, cleanAlternativeIds: ['p-almond'] }),
  off({ id: 'p-macadamia-soy', barcode: '8809129099009', name: '마카다미아 호두와 아몬드 두유 190ml', brand: '케이썬', category: 'plant-milk', rawIngredients: '원액두유 75%(대두), 정제수, 설탕, 땅콩페이스트, 호두혼합견과페이스트(땅콩 60%, 아몬드 30%, 호두 7%, 잣 3%), 대두유, 마카다미아페이스트, 16곡분말, 혼합제제(탄산칼슘, 아라비아검), 전분가공품, 유화제, 정제소금, 향료, 카라기난, 탄산수소나트륨, 수크랄로스(감미료)', allergyStatement: '대두, 땅콩, 호두, 잣, 메밀, 밀 함유', crossContaminationText: '우유, 알류, 토마토, 복숭아, 게, 닭고기, 쇠고기, 조개류(바지락)를 사용한 제품과 같은 제조시설에서 제조' }),
  off({ id: 'p-monksu-allulose', barcode: '8809308650410', name: '액상 알룰로스 530g', brand: '몽크슈', category: 'sauce', rawIngredients: '액상알룰로스, 스테비올배당체, 나한과추출분말', allergyStatement: '', sugarG: 0 }),
  off({ id: 'p-orga-yakgwa', barcode: '8809487823674', name: '한입에 쏙 우리밀 꼬마약과 200g', brand: '올가홀푸드', category: 'snack', rawIngredients: '우리밀백밀가루, 물엿, 채종유(채종유, 규소수지), 설탕, 조청쌀엿, 정제수, 정제소금, 탄산수소나트륨', allergyStatement: '밀 함유', crossContaminationText: '우유, 메밀, 땅콩, 대두, 고등어, 게, 새우, 돼지고기, 복숭아, 토마토, 호두, 닭고기, 쇠고기, 오징어, 잣, 알류(달걀), 조개류(굴 포함)를 사용한 제품과 같은 제조시설에서 제조' }),
  off({ id: 'p-suragan-veg-mandu', barcode: '8809546041056', name: '야채손만두 1.2kg', brand: '수라간', category: 'frozen', rawIngredients: '밀가루, 양배추, 돼지고기, 부추, 대파, 양파, 당면, 대두단백, 마늘, 생강, 간장, 설탕, 참기름, 후추, 정제소금, L-글루탐산나트륨(향미증진제), 폴리인산나트륨(산도조절제), 혼합제제(산도조절제, 산미료), 변성전분, 대두유', allergyStatement: '', transFatG: 0 }),
  off({ id: 'p-orga-rice-puff', barcode: '8809584340142', name: '유기농 쌀과자 40g', brand: '올가홀푸드', category: 'snack', rawIngredients: '유기농 백미 79.8%, 유기농 발아현미 20.2%', allergyStatement: '', sugarG: 0 }),
  off({ id: 'p-hbaf-wasabi', barcode: '8809617945115', name: '와사비맛 아몬드 40g', brand: '바프', category: 'snack', rawIngredients: '아몬드, 설탕, 물엿, 와사비맛시즈닝, 전분, 옥수수기름, 아스파탐(감미료), 페퍼민트향, 와사비분, 혼합제제, 유화제, 허브추출물', allergyStatement: '대두, 우유 함유', sugarG: 6, transFatG: 0, cleanAlternativeIds: ['p-almond'] }),
  off({ id: 'p-kopiko-sugarfree', barcode: '8996001330470', name: '코피코 무설탕 커피캔디 32g', brand: '마요라', category: 'snack', rawIngredients: '이소말트, 말티톨, 식물성유지(코코넛유), 커피추출물 4.9%, 대두레시틴, 버터(우유), 향료(커피향), 정제소금, 아세설팜칼륨(감미료)', allergyStatement: '우유, 대두 함유', cleanAlternativeIds: ['p-almond'] }),
  off({ id: 'p-bibigo-sesame-gim', barcode: '8801007881577', name: '비비고 참기름김 4g', brand: 'CJ제일제당', category: 'side', rawIngredients: '김, 옥수수유, 참기름(볶음참깨가루, 참깨), 정제소금, 기타가공품', allergyStatement: '' }),
];

/** 검색어 별칭. 규칙은 searchAliases.ts의 머리 주석과 같다. */
export const OFF_ALIASES: Readonly<Record<string, readonly string[]>> = {
  'p-spam': ['spam', 'luncheon meat'],
  'p-homerunball-melon': ['homerun ball melon'],
  'p-vegemil-blackbean': ['vegemil black bean soy milk'],
  'p-oreo-os': ['oreo os cereal'],
  'p-mini-ppusyeo-bbq': ['ppushu ppushu bbq', 'noodle snack'],
  'p-delmonte-apple': ['del monte apple drink'],
  'p-milkis-zero': ['milkis zero'],
  'p-pepsi-zero-lime': ['pepsi zero lime', 'diet cola'],
  'p-pepsi-250': ['pepsi cola'],
  'p-coca-cola-500': ['coca cola', 'coke'],
  'p-cheetos-bbq': ['cheetos smoky bbq'],
  'p-thedanbaek-choco': ['protein drink chocolate'],
  'p-binggrae-konjac-peach': ['konjac jelly peach'],
  'p-tofu-chip-potato': ['tofu chip potato'],
  'p-starbucks-cup-latte': ['starbucks cafe latte cup', '스벅'],
  'p-orion-grape-gummi': ['orion grape gummi'],
  'p-ohtte-fromage': ['ohtte cheese cake'],
  'p-lotte-bolognese': ['bolognese spaghetti'],
  'p-maeil-protein-soy': ['maeil high protein soy milk'],
  'p-maeil-soy-950': ['maeil soy milk'],
  'p-dongwon-peach-yogurt': ['peach drinking yogurt'],
  'p-woongjin-gyeolmyeongja': ['cassia seed tea'],
  'p-yonsei-vitamin': ['yonsei milk vitamin'],
  'p-nobrand-blackbean': ['no brand black bean soy milk'],
  'p-mammos-tteokbokki': ['tteokbokki snack'],
  'p-sajo-popcorn-butter': ['microwave popcorn butter'],
  'p-shilla-white-bread': ['artisan white bread'],
  'p-johncook-bratwurst': ['bratwurst', 'john cook deli'],
  'p-orga-monaka-mugwort': ['orga mugwort monaka'],
  'p-orga-monaka-sesame': ['orga sesame monaka'],
  'p-orga-jeonbyeong': ['black sesame rice cracker'],
  'p-macadamia-soy': ['macadamia walnut soy milk'],
  'p-monksu-allulose': ['liquid allulose', 'monk fruit'],
  'p-orga-yakgwa': ['mini yakgwa'],
  'p-suragan-veg-mandu': ['vegetable dumplings'],
  'p-orga-rice-puff': ['organic puffed rice'],
  'p-hbaf-wasabi': ['hbaf wasabi almond'],
  'p-kopiko-sugarfree': ['kopiko sugar free'],
  'p-bibigo-sesame-gim': ['bibigo sesame seaweed', 'roasted seaweed'],
};
