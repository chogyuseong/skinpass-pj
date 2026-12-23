/**
 * "최근 확인한 상품" 목록. 홈(HomeView)과 검색 창(AppShell의 QuickSearch)이 함께 쓴다.
 *
 * 저장소에는 상품 ID만 있다(recentProductIds). 내장 상품(PRODUCTS)에 없는 ID는 서버(D1)에만 있는 상품이라
 * 서버에서 조회해 보여 준다(QA-02). 내장 상품만 있으면 요청하지 않는다.
 * - 상품 내용과 우유 판정은 기기에 저장하지 않는다. 오래된 판정으로 차단 여부가 틀리지 않게,
 *   목록의 정보는 메모리(react-query)에만 두고 상품을 열면 App의 showProduct가 다시 조회한다.
 * - 조회에 실패하거나 오프라인이면 그 항목만 빠지고 나머지는 저장된 순서대로 보인다. 실패한 항목은 retry로,
 *   또는 목록을 다시 열 때(react-query가 실패한 조회를 다시 한다) 다시 묻는다.
 * - 서버에서 지워진 상품(404)은 실패로 세지 않고 조용히 빠진다. 없음은 성공(null)으로 캐시해 retry가 다시 묻지 않는다.
 *   저장소의 ID는 지우지 않는다. 최근 상품이 모두 지워진 것이면 hasRecent가 false라 예시 상품이 보인다.
 * 확인할 테스트: tests/home.test.tsx의 "서버에만 있는 상품"
 */

import { useQueries } from '@tanstack/react-query';
import { PRODUCTS } from '../../shared/data/seedData.ts';
import type { Product } from '../../shared/types/domain.ts';
import { fetchProductOrMissing } from './api.ts';
import { useSkinPassStore } from '../store/useSkinPassStore.ts';

export interface RecentProducts {
  /** 보여 줄 수 있는 상품. 저장된 순서대로다. */
  products: Product[];
  /** 보여 줄(또는 불러오는 중이거나 불러오지 못한) 최근 상품이 하나라도 있는지. 없을 때만 예시 상품을 보여 준다. */
  hasRecent: boolean;
  /** 서버에 묻는 중인 상품 수 */
  loading: number;
  /** 서버에서 불러오지 못한 상품 수 */
  failed: number;
  retry: () => void;
}

export function useRecentProducts(): RecentProducts {
  const recent = useSkinPassStore((s) => s.recentProductIds);
  const remoteIds = recent.filter((id) => !PRODUCTS.some((p) => p.id === id));
  const results = useQueries({
    queries: remoteIds.map((id) => ({
      queryKey: ['recent-product', id],
      // 연결 실패·5xx는 오류로 던져 성공으로 캐시되지 않고 다시 물을 수 있게 한다. 없음(404)은 null로 캐시한다.
      queryFn: async (): Promise<Product | null> => {
        const hit = await fetchProductOrMissing(id);
        return hit === 'missing' ? null : hit.product;
      },
    })),
  });
  const byId = new Map(remoteIds.map((id, i) => [id, results[i]!]));
  const products = recent.flatMap((id) => PRODUCTS.find((p) => p.id === id) ?? byId.get(id)?.data ?? []);
  return {
    products,
    // 서버에서 지워진 것(성공했지만 null)만 빼고 센다. 불러오는 중이거나 실패한 항목은 있는 것으로 본다.
    hasRecent: recent.some((id) => { const r = byId.get(id); return !r || !(r.isSuccess && r.data === null); }),
    loading: results.filter((r) => r.isPending && r.isFetching).length,
    failed: results.filter((r) => r.isError && !r.isFetching).length,
    retry: () => { for (const r of results) if (r.isError) void r.refetch(); },
  };
}
