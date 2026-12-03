/**
 * 차단 모드의 우유 판정. 글자 해석(엔진)은 '있음'을 찾는 데만 쓰고, '없음'은 사람이 포장지로 확인한 상품에만 쓴다.
 *
 *   present     검수, 엔진, 안전망 중 하나라도 우유를 찾거나 의심함
 *   absent      아래 조건을 모두 만족함("우유 표시 없음"으로 보여준다. '안전'이라는 말은 쓰지 않는다)
 *   unverified  나머지 전부
 *
 * 엔진이 새로운 표기를 놓치더라도 검수 전이면 absent가 아니라 unverified가 된다. 이것이 이 구조의 핵심이다.
 * 조건을 느슨하게 바꾸지 않는다. 바꾸면 tests/dairyVerdict.test.ts에 이유가 되는 예를 함께 더한다.
 */

import type { Product, SkinLoadResult, SkinProfile } from '../types/domain.ts';

/** 검수의 유효기간(일). 제조사가 원재료를 바꿀 수 있어 기간을 둔다. 약 6개월이며 안전과 검수 부담을 절충한 값이다. */
export const VALID_DAYS = 183;

const DAY = 86_400_000;

/** 검수 날짜와 비교하는 오늘. 서버는 UTC로 돌기 때문에 한국 날짜로 맞춘다. */
export const todayInKorea = (now = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(now);

// YYYY-MM-DD를 날짜 번호로 바꾼다. 없는 날짜(2026-02-31)나 다른 형식이면 null.
function dayNumber(text: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const time = Date.parse(`${text}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(text) ? time / DAY : null;
}

/** 판정에 필요한 상품 정보. 사진 판독처럼 등록된 상품이 아니면 null을 쓴다. */
export type Verification = Pick<Product, 'barcode' | 'milkOnLabel' | 'verifiedOn'>;

/** 우유 없음 검수가 있고 유효기간 안인지. 바코드로 찾았는지는 여기서 보지 않는다. */
export function isVerifiedMilkFree(p: Verification, today: string): boolean {
  if (p.milkOnLabel !== false || !p.barcode || !p.verifiedOn) return false;
  const [checked, now] = [dayNumber(p.verifiedOn), dayNumber(today)];
  return checked !== null && now !== null && checked <= now && now - checked <= VALID_DAYS;
}

export interface DairyVerdict {
  status: 'present' | 'absent' | 'unverified';
  /** 화면에 보여줄 이유 */
  reason: string;
}

/**
 * 확인되지 않음의 이유를 사용자에게 알리는 문구로 나눈다. 판정은 바꾸지 않는다(위의 isVerifiedMilkFree가 정한다).
 * 확인할 테스트: tests/explain.test.tsx의 "확인되지 않음의 이유"
 */
function unverifiedReason(product: Verification | null, today: string): string {
  if (!product) return '등록된 상품이 아니라 포장지를 확인한 기록이 없습니다';
  if (!product.verifiedOn) return '아직 포장지 확인을 마치지 않은 상품입니다';
  const [checked, now] = [dayNumber(product.verifiedOn), dayNumber(today)];
  if (checked !== null && now !== null && now - checked > VALID_DAYS) return `${product.verifiedOn}에 확인했지만 6개월이 지나 다시 확인해야 합니다`;
  return '포장지로 확인한 기록이 없거나 확인한 지 오래되었습니다';
}

export function dairyVerdict(
  result: Pick<SkinLoadResult, 'axes' | 'dairySuspected' | 'hasCrossContaminationDairy'>,
  product: Verification | null,
  { profile, byBarcode, today = todayInKorea() }: { profile: SkinProfile; byBarcode: boolean; today?: string },
): DairyVerdict {
  if (product?.milkOnLabel === true) return { status: 'present', reason: '포장지에서 우유 표시를 확인한 상품입니다' };
  if (result.axes.dairy > 0) return { status: 'present', reason: '유제품 성분이 확인되었습니다' };
  if (result.dairySuspected) return { status: 'present', reason: '유제품일 수 있는 표기가 있습니다' };
  if (profile.strictCrossContamination && result.hasCrossContaminationDairy) return { status: 'present', reason: '우유를 쓰는 시설에서 제조된 상품입니다' };
  if (!product || !isVerifiedMilkFree(product, today)) return { status: 'unverified', reason: unverifiedReason(product, today) };
  // 이름이 같은 다른 상품일 수 있으므로, 손에 든 상품의 바코드로 찾았을 때만 인정한다.
  if (!byBarcode) return { status: 'unverified', reason: '바코드를 비추면 이 상품의 확인 기록을 볼 수 있습니다' };
  return { status: 'absent', reason: `${product.verifiedOn}에 포장지를 확인했습니다` };
}
