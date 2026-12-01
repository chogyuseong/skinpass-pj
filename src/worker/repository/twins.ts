/**
 * 같은 상품이 D1에서 두 행으로 나뉜 경우를 다루는 순수 함수. D1 조회는 d1.ts가 한다.
 *
 * 나뉘는 경우: 한 행은 시드 ID만, 다른 행은 바코드만 내장 상품과 같다. 행의 ID와 바코드가 서로 다른 내장 상품을 가리킬 수도 있다.
 * 이 파일의 규칙을 고치면 tests/worker.test.ts의 "나뉜 경우"와 "나뉜 행"을 확인한다.
 */

import { PRODUCTS } from '../../shared/data/seedData.ts';
import { isDairyBlocked, tryAnalyzeProduct } from '../../shared/engine/productAnalysis.ts';
import { DEFAULT_PROFILE, type Product } from '../../shared/types/domain.ts';

/**
 * 이 행이 가리키는 내장 상품 전부. ID나 바코드 중 하나라도 같으면 가리키는 것으로 본다.
 * 하나만 고르면 안 된다. 행이 두 상품에 걸쳐 있을 때 나머지 하나의 '우유 있음'을 놓친다(독립 리뷰 14-1).
 */
export const linkedTo = (row: Product): Product[] =>
  PRODUCTS.filter((p) => p.id === row.id || (p.barcode !== null && p.barcode === row.barcode));

/** 이 행의 ID가 다른 내장 상품의 것인지. 그런 행의 이름과 원재료는 owner의 것이라고 믿을 수 없다. */
export const hasOtherId = (row: Product, owner: Product): boolean => PRODUCTS.some((p) => p.id === row.id && p.id !== owner.id);

/**
 * ID와 바코드가 서로 다른 내장 상품을 가리키는지. 어느 상품의 포장지를 본 것인지 알 수 없어 '우유 없음' 검수를 인정하지 않는다.
 * 인정하면 다른 상품의 이름으로 "우유 표시 없음"이 나오거나, 다른 상품의 검수로 대체품이 추천된다(독립 리뷰 15-3).
 */
export const isCrossed = (row: Product): boolean => linkedTo(row).length > 1;

/** 같은 내장 상품을 하나라도 함께 가리키는지. 시드에 없는 상품은 이어 줄 기준이 없어 항상 false다. */
export const isTwin = (a: Product, b: Product): boolean => {
  const links = linkedTo(b);
  return linkedTo(a).some((p) => links.includes(p));
};

/**
 * 목록에서 같은 ID는 한 번만, 나뉜 상품은 바코드가 있는 행만 남긴다.
 * - 서로 다른 바코드를 가진 행은 다른 포장일 수 있어 둘 다 남긴다.
 * - 다른 내장 상품의 ID를 가진 행 때문에 버리지 않는다. 버리면 그 상품이 목록에서 사라진다(독립 리뷰 15-6).
 * - 버릴 행에서만 유제품이 확인되면 버리지 않는다. 버리면 목록에서 차단 표시가 사라진다(독립 리뷰 14-2). 원재료가 비어 채점할 수 없는 행도 표시가 없어 남길 행이 못 된다.
 */
export function withoutTwins(products: readonly Product[]): Product[] {
  const unique = products.filter((p, i) => products.findIndex((other) => other.id === p.id) === i);
  return unique.filter((p) =>
    p.barcode !== null || !unique.some((other) => other !== p && other.barcode !== null && isTwin(p, other) && !hasOtherId(other, p) && (!isDairyBlocked(p) || (isDairyBlocked(other) && tryAnalyzeProduct(other, DEFAULT_PROFILE) !== null))));
}
