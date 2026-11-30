/**
 * 상품 조회 API. 바코드, ID, 검색.
 */

import { Hono } from 'hono';
import { normalizeBarcode } from '../../shared/engine/barcode.ts';
import type { Env } from '../env.ts';
import { getRepository } from '../repository/index.ts';
import { isLimited } from '../security.ts';

export const products = new Hono<{ Bindings: Env }>()
  // 알레르기 정보가 바뀌면 바로 반영되어야 하므로 중간 캐시에 남기지 않는다.
  .use(async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
  })
  .get('/id/:id', async (c) => {
    const id = c.req.param('id');
    if (!/^[\w-]{1,40}$/.test(id)) return c.json({ message: '상품을 다시 선택해 주세요.' }, 400);
    const repository = getRepository(c.env.DB);
    const [product] = await repository.findByIds([id]);
    if (!product) return c.json({ message: '상품을 찾을 수 없습니다.' }, 404);
    return c.json({ product, alternatives: await repository.findByIds(product.cleanAlternativeIds) });
  })
  .get('/barcode/:code', async (c) => {
    const raw = c.req.param('code');
    if (!/^\d{8,14}$/.test(raw)) return c.json({ message: '바코드 숫자를 다시 확인해 주세요.' }, 400);
    const code = normalizeBarcode(raw);
    const repository = getRepository(c.env.DB);
    const product = await repository.findByBarcode(code);
    if (!product) return c.json({ message: '아직 등록되지 않은 상품입니다.' }, 404);
    return c.json({ product, alternatives: await repository.findByIds(product.cleanAlternativeIds) });
  })
  .get('/search', async (c) => {
    // 검색은 표 전체를 훑는 유일한 조회라서 한 주소가 지나치게 부르지 못하게 한다. 걸리면 앱은 내장 상품에서 찾는다.
    if (await isLimited(c, c.env.SEARCH_LIMITER)) return c.json({ message: '요청이 많았습니다. 잠시 후 다시 시도해 주세요.' }, 429);
    const q = (c.req.query('q') ?? '').slice(0, 40);
    return c.json({ products: await getRepository(c.env.DB).searchProducts(q) });
  });
