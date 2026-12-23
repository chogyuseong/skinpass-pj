/**
 * 서버와 통신하는 함수. 화면은 fetch를 직접 쓰지 않고 이 파일을 거친다.
 *
 * - 상품과 메뉴 응답은 스키마로 검증하고 reconcile, reconcileMenu를 거친다. 오래된 서버 정보가 최신 내장 정보를 덮지 않게 하기 위해서다.
 * - 실패했을 때 사용자에게 보여줄 말은 ApiError의 message에 담는다.
 */

import { FRANCHISE_MENUS, PRODUCTS } from '../../shared/data/seedData.ts';
import { normalizeBarcode } from '../../shared/engine/barcode.ts';
import { isDairyBlocked, newerProduct } from '../../shared/engine/productAnalysis.ts';
import { matchProducts } from '../../shared/engine/search.ts';
import { z } from 'zod';
import { extractedFoodSchema, menuSchema, productSchema, type DairyStatus, type ExtractedFoodPayload, type FranchiseMenu, type Product, type SkinProfile } from '../../shared/types/domain.ts';

/** 사용자에게 그대로 보여줄 수 있는 안내 문구를 담은 오류 */
export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

// 공통 요청. 시간 제한을 두고, 실패하면 사용자에게 보여줄 수 있는 문구로 바꾼다.
async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 4000): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw new ApiError(0, '연결 상태를 확인한 뒤 다시 시도해 주세요.');
  }
  const body: unknown = await response.json().catch(() => null);
  if (response.ok && body) return body as T;
  const message = (body as { message?: unknown } | null)?.message;
  throw new ApiError(response.status || 502, typeof message === 'string' ? message : '잠시 후 다시 시도해 주세요.');
}

export interface ProductHit { product: Product; alternatives: Product[] }

export const localAlternatives = (product: Product) => PRODUCTS.filter((p) => product.cleanAlternativeIds.includes(p.id));

/**
 * 서버 정보가 앱에 내장된 정보보다 오래됐으면 내장 정보를 쓴다.
 * ID가 같은 상품을 먼저 본다. 한 번에 찾으면 배열에서 먼저 나오는 쪽이 골라져, 바코드만 같은 다른 상품으로 바뀔 수 있다(독립 리뷰 15-2).
 */
export const reconcile = (p: Product): Product =>
  newerProduct(p, PRODUCTS.find((x) => x.id === p.id) ?? PRODUCTS.find((x) => p.barcode !== null && x.barcode === p.barcode));

const hitSchema = z.object({ product: productSchema, alternatives: z.array(z.unknown()) });

/**
 * 목록에서 형식이 맞는 상품만 남긴다. 한 행이 잘못됐다고 나머지(특히 '우유 있음' 검수)를 버리지 않는다.
 * 서버의 두 행이 reconcile을 거쳐 같은 상품이 되면 한 번만 남긴다. 우유 있음, 그다음 유제품이 확인된 쪽을 남긴다(독립 리뷰 14-8).
 */
const validProducts = (rows: readonly unknown[]): Product[] => {
  const strictness = (p: Product) => (p.milkOnLabel === true ? 2 : isDairyBlocked(p) ? 1 : 0);
  const byId = new Map<string, Product>();
  for (const row of rows) {
    const parsed = productSchema.safeParse(row);
    if (!parsed.success) continue;
    const product = reconcile(parsed.data);
    const kept = byId.get(product.id);
    if (!kept || strictness(product) > strictness(kept)) byId.set(product.id, product);
  }
  return [...byId.values()];
};

async function requestHit(path: string): Promise<ProductHit> {
  const parsed = hitSchema.safeParse(await request<unknown>(path, { cache: 'no-store' }));
  if (!parsed.success) throw new ApiError(502, '잠시 후 다시 시도해 주세요.');
  return { product: reconcile(parsed.data.product), alternatives: validProducts(parsed.data.alternatives) };
}

/** 서버의 최신 상품 정보. 확인할 수 없으면 null. */
export const fetchProduct = (id: string): Promise<ProductHit | null> =>
  requestHit(`/api/products/id/${encodeURIComponent(id)}`).catch(() => null);

/**
 * fetchProduct와 같지만 없음과 실패를 나눈다. 서버가 없다고(404) 답하면 'missing', 연결 실패·5xx·형식 오류는 ApiError를 던진다.
 * 최근 목록(useRecentProducts)이 지워진 상품을 실패로 세지 않게 쓴다.
 */
export const fetchProductOrMissing = (id: string): Promise<ProductHit | 'missing'> =>
  requestHit(`/api/products/id/${encodeURIComponent(id)}`).catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) return 'missing' as const;
    throw error;
  });

export interface BarcodeResult {
  hit: ProductHit;
  /** 실제로 비춘 바코드. 돌려받은 상품의 바코드와 같을 때만 검수를 인정한다. */
  code: string;
  /** 내장 정보를 먼저 보여준 경우, 서버의 최신 정보를 가져오는 함수 */
  refresh: (() => Promise<ProductHit | null>) | null;
}

/** 기기에 있는 상품은 서버를 기다리지 않고 보여준 뒤 최신 정보로 갱신한다. */
export async function lookupBarcode(code: string): Promise<BarcodeResult> {
  const normalized = normalizeBarcode(code);
  const load = () => requestHit(`/api/products/barcode/${encodeURIComponent(normalized)}`);
  const local = PRODUCTS.find((p) => p.barcode === normalized);
  if (local) return { code: normalized, hit: { product: local, alternatives: localAlternatives(local) }, refresh: () => load().catch(() => null) };
  return { code: normalized, hit: await load(), refresh: null };
}

export const reportLabel = (barcode: string) =>
  request<{ ok: true }>('/api/reports', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ barcode }) });

// 아침 체크인 알림(lib/push.ts). 서버에는 푸시 주소와 시각만 보낸다.
export const fetchPushKey = () => request<{ publicKey: string }>('/api/push/key');
export const savePushSubscription = (endpoint: string, hour: number) =>
  request<{ ok: true }>('/api/push', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint, hour }) });
export const removePushSubscription = (endpoint: string) =>
  request<{ ok: true }>('/api/push/unsubscribe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint }) });

export const requestProduct = (barcode: string) =>
  request<{ ok: true }>('/api/requests', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ barcode }) });

/** 검색 결과. unchecked가 true면 서버에서 확인하지 못해 기기에 내장된 상품에서만 찾은 것이다. */
export interface SearchResult { products: Product[]; unchecked: boolean }

/**
 * 서버에서 찾고, 실패하면 내장 상품에서 찾는다.
 * 실패를 '없음'과 구분해 돌려준다. 화면이 서버 오류를 "찾는 상품이 없습니다"로 말하지 않게 하기 위해서다.
 */
export async function searchProducts(query: string): Promise<SearchResult> {
  try {
    const body = await request<unknown>(`/api/products/search?q=${encodeURIComponent(query)}`);
    const rows = z.object({ products: z.array(z.unknown()) }).parse(body).products;
    const products = validProducts(rows);
    // 받은 행이 모두 잘못됐다면 서버 응답을 믿지 않고 내장 정보에서 찾는다.
    if (rows.length > 0 && products.length === 0) throw new Error('invalid rows');
    return { products, unchecked: false };
  } catch {
    return { products: matchProducts(PRODUCTS, query), unchecked: true };
  }
}

// 메뉴에는 날짜가 없으므로 우유 여부를 더 엄격하게 말하는 쪽을 쓴다.
const STRICTNESS: Record<DairyStatus, number> = { none: 0, unverified: 1, contains: 2 };
function reconcileMenu(server: FranchiseMenu): FranchiseMenu {
  const bundled = FRANCHISE_MENUS.find((m) => m.id === server.id);
  return bundled && STRICTNESS[bundled.dairyStatus] > STRICTNESS[server.dairyStatus] ? bundled : server;
}

export async function fetchMenus(): Promise<readonly FranchiseMenu[]> {
  try {
    const body = await request<unknown>('/api/franchises');
    return z.object({ menus: z.array(menuSchema).min(1) }).parse(body).menus.map(reconcileMenu);
  } catch {
    return FRANCHISE_MENUS;
  }
}

export async function scanLabel(image: { imageBase64: string; mimeType: string }, profile: SkinProfile) {
  const body = await request<{ extracted: ExtractedFoodPayload; alternatives: Product[] }>(
    '/api/scan/vision',
    { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...image, profile }) },
    12_000,
  );
  return { extracted: extractedFoodSchema.parse(body.extracted), alternatives: validProducts(z.array(z.unknown()).parse(body.alternatives)) };
}
