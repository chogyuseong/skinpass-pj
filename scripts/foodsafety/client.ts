/**
 * 식품안전나라에서 상품 정보를 모은다. C005는 바코드와 품목, C002는 신고된 원재료다.
 *
 * 여기서 얻은 원재료만으로 우유 없음을 판단하지 않는다. 알레르기 표시가 없고 속 재료가 가려진 항목이 많다.
 */

import { z } from 'zod';
import { isEan } from '../../src/shared/engine/barcode.ts';
import { splitIngredients } from '../../src/shared/engine/skinLoadEngine.ts';
import type { ReviewItem } from './review.ts';

export { isEan };

const BASE = 'https://openapi.foodsafetykorea.go.kr/api';
// 한 번에 받는 최대 개수. 넘으면 일부만 쓰지 않고 멈춘다.
const PAGE = 20;
const barcodeRow = z.object({
  BAR_CD: z.string(), PRDLST_NM: z.string(), BSSH_NM: z.string(), PRDLST_DCNM: z.string(), PRDLST_REPORT_NO: z.string(),
  END_DT: z.string().default(''), CLSBIZ_DT: z.string().default(''),
});
const rawRow = z.object({ PRDLST_REPORT_NO: z.string(), RAWMTRL_NM: z.string(), CHNG_DT: z.string().default('') });

export type Client = <T>(service: 'C005' | 'C002', filter: string, row: z.ZodType<T>) => Promise<T[]>;

/** 주소에 인증키가 들어가므로 오류 메시지에 주소나 원래 오류를 넣지 않는다. */
export function createClient(apiKey: string, fetcher: typeof fetch = fetch): Client {
  return async (service, filter, row) => {
    let body: unknown;
    try {
      const response = await fetcher(`${BASE}/${encodeURIComponent(apiKey)}/${service}/json/1/${PAGE}/${filter}`, { signal: AbortSignal.timeout(20_000) });
      if (!response.ok) throw new Error();
      body = await response.json();
    } catch {
      throw new Error(`식품안전나라 ${service} 응답을 읽지 못했습니다.`);
    }
    const envelope = z.object({ total_count: z.coerce.number().optional(), RESULT: z.object({ CODE: z.string() }), row: z.array(row).default([]) });
    const parsed = envelope.safeParse((body as Record<string, unknown> | null)?.[service]);
    if (!parsed.success) throw new Error(`식품안전나라 ${service} 응답 형식이 다릅니다.`);
    if (Number(parsed.data.total_count ?? 0) > PAGE) throw new Error(`식품안전나라 ${service} 결과가 너무 많아 일부만 받을 수 있습니다. 직접 확인해 주세요.`);
    const { CODE } = parsed.data.RESULT;
    if (CODE === 'INFO-200') return [];
    if (CODE !== 'INFO-000') throw new Error(`식품안전나라 ${service} 오류 코드 ${CODE}`);
    return parsed.data.row;
  };
}

// 속 재료가 가려질 수 있는 원재료 이름. 우유가 숨어 있을 수 있어 경고한다.
const COMPOUND = /식물성크림|크리머|크림|혼합제제|복합조미|조미식품|향미|시즈닝|소스|가공품|베이스|프리믹스|조제|유지|초콜릿|과자|빵류/g;

/** 검수 대기 항목을 만든다. 우유 여부는 채우지 않는다: 이 API에는 알레르기 표시가 없다. */
export async function collectCandidate(api: Client, barcode: string): Promise<ReviewItem | null> {
  if (!isEan(barcode)) throw new Error('바코드 숫자가 올바르지 않습니다.');
  const rows = (await api('C005', `BAR_CD=${barcode}`, barcodeRow)).filter((r) => r.BAR_CD === barcode);
  const active = rows.filter((r) => !r.END_DT && !r.CLSBIZ_DT);
  const chosen = active[0] ?? rows[0];
  if (!chosen) return null;
  const warnings = ['신고 원재료는 라벨의 표기 순서와 다를 수 있고 알레르기 표시가 없습니다. 포장지를 보고 채우세요.'];
  if (active.length === 0) warnings.push('단종되었거나 폐업한 품목입니다.');
  if (new Set(active.map((r) => r.PRDLST_REPORT_NO)).size > 1) {
    warnings.push(`같은 바코드에 여러 품목이 있습니다: ${active.map((r) => `${r.PRDLST_NM}(${r.PRDLST_REPORT_NO})`).join(', ')}`);
  }
  const sources = active.length > 0 ? active : rows;
  const materials: z.infer<typeof rawRow>[] = [];
  for (const reportNo of new Set(sources.map((r) => r.PRDLST_REPORT_NO))) {
    const found = (await api('C002', `PRDLST_REPORT_NO=${encodeURIComponent(reportNo)}`, rawRow)).filter((r) => r.PRDLST_REPORT_NO === reportNo);
    if (found.length === 0) warnings.push(`품목 ${reportNo}의 신고 원재료를 찾지 못했습니다.`);
    materials.push(...found);
  }
  // 공장마다 원재료가 다를 수 있어 모두 합친다. 검수할 때 어느 한 곳에라도 유제품이 있으면 걸러진다.
  const registeredIngredients = [...new Set(materials.flatMap((r) => splitIngredients(r.RAWMTRL_NM)))].join(', ');
  const hidden = [...new Set(registeredIngredients.match(COMPOUND) ?? [])];
  if (hidden.length > 0) warnings.push(`속 재료가 가려진 항목이 있습니다: ${hidden.join(', ')}`);
  return {
    barcode, name: chosen.PRDLST_NM, brand: chosen.BSSH_NM, category: chosen.PRDLST_DCNM,
    registeredIngredients, registeredChangedOn: materials.map((r) => r.CHNG_DT).sort().at(-1) ?? '', warnings,
    labelIngredients: '', allergyStatement: '', crossContaminationText: '',
    sugarG: null, transFatG: null, carbsG: null, fiberG: null,
    milkOnLabel: null, reviewedOn: null, confirmDairyRemoved: false, firstCheck: null,
  };
}
