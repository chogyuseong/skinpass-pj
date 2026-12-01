/**
 * 상품·메뉴 저장소. D1이 있으면 D1을, 없으면 내장 시드를 쓴다.
 *
 * 조회를 추가하려면 Repository에 함수를 더하고 memoryRepository와 d1.ts 양쪽에 구현한 뒤, getRepository에도 연결한다.
 */

import type { D1Database } from '@cloudflare/workers-types';
import { FRANCHISE_MENUS, PRODUCTS } from '../../shared/data/seedData.ts';
import { matchMenus, matchProducts, type FranchiseFilter } from '../../shared/engine/search.ts';
import type { FranchiseMenu, Product } from '../../shared/types/domain.ts';
import { createD1Repository } from './d1.ts';

export interface Repository {
  findByBarcode(code: string): Promise<Product | null>;
  findByIds(ids: readonly string[]): Promise<Product[]>;
  /** 여러 바코드를 한 번에 찾는다. 돌려주는 순서는 정해져 있지 않으므로 barcode로 짝을 맞춘다. */
  findByBarcodes(codes: readonly string[]): Promise<Product[]>;
  searchProducts(query: string): Promise<Product[]>;
  listMenus(filter: FranchiseFilter): Promise<FranchiseMenu[]>;
}

export const SEARCH_LIMIT = 30;

export const memoryRepository: Repository = {
  findByBarcode: async (code) => PRODUCTS.find((p) => p.barcode === code) ?? null,
  findByIds: async (ids) => PRODUCTS.filter((p) => ids.includes(p.id)),
  findByBarcodes: async (codes) => PRODUCTS.filter((p) => p.barcode !== null && codes.includes(p.barcode)),
  searchProducts: async (query) => matchProducts(PRODUCTS, query).slice(0, SEARCH_LIMIT),
  listMenus: async (filter) => matchMenus(FRANCHISE_MENUS, filter),
};

/** 마이그레이션 전(no such table)에만 내장 데이터를 쓴다. 다른 오류는 숨기지 않는다. */
export function getRepository(db: D1Database | undefined): Repository {
  if (!db) return memoryRepository;
  const d1 = createD1Repository(db);
  const orMemory = async <T>(primary: () => Promise<T>, fallback: () => Promise<T>): Promise<T> => {
    try {
      return await primary();
    } catch (error) {
      if (error instanceof Error && error.message.includes('no such table')) return fallback();
      throw error;
    }
  };
  return {
    findByBarcode: (code) => orMemory(() => d1.findByBarcode(code), () => memoryRepository.findByBarcode(code)),
    findByIds: (ids) => orMemory(() => d1.findByIds(ids), () => memoryRepository.findByIds(ids)),
    findByBarcodes: (codes) => orMemory(() => d1.findByBarcodes(codes), () => memoryRepository.findByBarcodes(codes)),
    searchProducts: (q) => orMemory(() => d1.searchProducts(q), () => memoryRepository.searchProducts(q)),
    listMenus: (f) => orMemory(() => d1.listMenus(f), () => memoryRepository.listMenus(f)),
  };
}
