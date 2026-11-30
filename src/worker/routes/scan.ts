/**
 * 라벨 사진 판독 API와 상품 채점 API(/sample, 지금 앱은 기기에서 직접 채점하므로 부르지 않는다).
 *
 * 사진 판독은 PHOTO_SCAN이 'on'일 때만 동작한다. 검사 순서(켜짐, 출처, 형식, 호출 한도, 키)는 비용과 개인정보를
 * 지키기 위한 것이므로 바꾸지 않는다. 점수는 모델이 아니라 analyzeFoodSkinLoad가 계산한다.
 */

import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { analyzeProduct, cleanOnly, suggestAlternativeIds, toPayload } from '../../shared/engine/productAnalysis.ts';
import { InsufficientLabelDataError, analyzeFoodSkinLoad } from '../../shared/engine/skinLoadEngine.ts';
import { skinProfileSchema, type ExtractedFoodPayload, type Product, type SkinProfile } from '../../shared/types/domain.ts';
import type { Env } from '../env.ts';
import { getRepository, type Repository } from '../repository/index.ts';
import { isForeignOrigin, isLimited } from '../security.ts';
import { VisionError, extractLabel } from '../services/geminiVision.ts';

// 1.5MB 이미지를 base64로 옮기면 약 2MB다.
const MAX_BODY = 2_200_000;

const OFF_MESSAGE = '지금은 사진 판독을 사용할 수 없습니다. 바코드나 상품 검색을 이용해 주세요.';

const visionSchema = z.object({
  imageBase64: z.string().min(1).regex(/^[A-Za-z0-9+/]+={0,2}$/),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  profile: skinProfileSchema,
});
const sampleSchema = z.object({ sampleId: z.string().max(40), profile: skinProfileSchema });

// product가 있으면 등록된 상품이므로 사람이 확인한 우유 여부(milkOnLabel)까지 반영해 채점한다.
async function analyze(extracted: ExtractedFoodPayload, profile: SkinProfile, repository: Repository, product: Product | null = null) {
  const result = product ? analyzeProduct(product, profile) : analyzeFoodSkinLoad(extracted, profile);
  const candidates = await repository.findByIds(suggestAlternativeIds(extracted.productName, result));
  return { extracted, result, alternatives: cleanOnly(candidates, profile) };
}

export const scan = new Hono<{ Bindings: Env }>()
  .use(bodyLimit({ maxSize: MAX_BODY, onError: (c) => c.json({ message: '사진 용량이 큽니다. 다시 촬영해 주세요.' }, 413) }))
  .post('/vision', async (c) => {
    if (c.env.PHOTO_SCAN !== 'on') return c.json({ message: OFF_MESSAGE }, 503);
    if (isForeignOrigin(c)) {
      return c.json({ message: '허용되지 않은 요청입니다.' }, 403);
    }
    const body = visionSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ message: '사진을 읽을 수 없습니다. 다시 촬영해 주세요.' }, 400);
    if (await isLimited(c, c.env.SCAN_LIMITER)) {
      return c.json({ message: '촬영이 많았습니다. 1분 뒤에 다시 시도해 주세요.' }, 429);
    }
    const apiKey = c.env.GEMINI_API_KEY;
    if (!apiKey) return c.json({ message: OFF_MESSAGE }, 503);
    const { profile, ...image } = body.data;
    try {
      const extracted = await extractLabel(image, { apiKey, model: c.env.GEMINI_MODEL });
      return c.json(await analyze(extracted, profile, getRepository(c.env.DB)));
    } catch (error) {
      if (error instanceof InsufficientLabelDataError) return c.json({ message: error.message }, 422);
      if (!(error instanceof VisionError)) throw error;
      console.warn('vision', error.kind, error.message);
      return error.kind === 'timeout'
        ? c.json({ message: '판독 시간이 초과되었습니다. 다시 촬영해 주세요.' }, 504)
        : c.json({ message: '라벨을 판독하지 못했습니다. 잠시 후 다시 촬영해 주세요.' }, 502);
    }
  })
  .post('/sample', async (c) => {
    const body = sampleSchema.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ message: '예시 상품을 다시 선택해 주세요.' }, 400);
    const repository = getRepository(c.env.DB);
    const [product] = await repository.findByIds([body.data.sampleId]);
    if (!product) return c.json({ message: '예시 상품을 찾을 수 없습니다.' }, 404);
    return c.json(await analyze(toPayload(product), body.data.profile, repository, product));
  });
