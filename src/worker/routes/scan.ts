/**
 * 상품 채점 API(/sample, 지금 앱은 기기에서 직접 채점하므로 부르지 않는다).
 * 라벨 사진 판독(/vision, 한 업체의 모델 전용)은 2026-12-28에 음식 사진의 모델 자리(routes/photo.ts, photo/)로 바꾸고 지웠다.
 */

import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { analyzeProduct, cleanOnly, suggestAlternativeIds, toPayload } from '../../shared/engine/productAnalysis.ts';
import { skinProfileSchema, type Product, type SkinProfile } from '../../shared/types/domain.ts';
import type { Env } from '../env.ts';
import { getRepository, type Repository } from '../repository/index.ts';

const sampleSchema = z.object({ sampleId: z.string().max(40), profile: skinProfileSchema });

// 등록된 상품이므로 사람이 확인한 우유 여부(milkOnLabel)까지 반영해 채점한다.
async function analyze(product: Product, profile: SkinProfile, repository: Repository) {
  const extracted = toPayload(product);
  const result = analyzeProduct(product, profile);
  const candidates = await repository.findByIds(suggestAlternativeIds(extracted.productName, result));
  return { extracted, result, alternatives: cleanOnly(candidates, profile) };
}

export const scan = new Hono<{ Bindings: Env }>()
  .use(bodyLimit({ maxSize: 10_000, onError: (c) => c.json({ message: '요청을 다시 확인해 주세요.' }, 413) }))
  .post('/sample', async (c) => {
    const body = sampleSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ message: '예시 상품을 다시 선택해 주세요.' }, 400);
    const repository = getRepository(c.env.DB);
    const [product] = await repository.findByIds([body.data.sampleId]);
    if (!product) return c.json({ message: '예시 상품을 찾을 수 없습니다.' }, 404);
    return c.json(await analyze(product, body.data.profile, repository));
  });
