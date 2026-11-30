import { FRANCHISE_MENUS, PRODUCTS } from '../../shared/data/seedData.ts';
import { matchProducts } from '../../shared/engine/search.ts';
import { extractedFoodSchema, type ExtractedFoodPayload, type FranchiseMenu, type Product, type SkinProfile } from '../../shared/types/domain.ts';

/** 사용자에게 그대로 보여줄 수 있는 안내 문구를 담은 오류 */
export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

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

/** 기기에 있는 상품은 짧게만 서버를 기다린다. 매장에서 0.5초 안에 결과가 보여야 한다. */
export async function lookupBarcode(code: string): Promise<ProductHit> {
  const normalized = code.length === 12 ? `0${code}` : code;
  const local = PRODUCTS.find((p) => p.barcode === normalized);
  try {
    return await request<ProductHit>(`/api/products/barcode/${encodeURIComponent(normalized)}`, {}, local ? 350 : 4000);
  } catch (error) {
    if (local) return { product: local, alternatives: localAlternatives(local) };
    throw error;
  }
}

export async function searchProducts(query: string): Promise<Product[]> {
  try {
    return (await request<{ products: Product[] }>(`/api/products/search?q=${encodeURIComponent(query)}`)).products;
  } catch {
    return matchProducts(PRODUCTS, query);
  }
}

export async function fetchMenus(): Promise<readonly FranchiseMenu[]> {
  try {
    return (await request<{ menus: FranchiseMenu[] }>('/api/franchises')).menus;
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
  return { extracted: extractedFoodSchema.parse(body.extracted), alternatives: body.alternatives };
}
