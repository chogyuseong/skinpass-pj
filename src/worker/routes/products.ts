import { Hono } from 'hono';
import type { Env } from '../env.ts';
import { getRepository } from '../repository/index.ts';

export const products = new Hono<{ Bindings: Env }>()
  .get('/barcode/:code', async (c) => {
    const raw = c.req.param('code');
    if (!/^\d{8,14}$/.test(raw)) return c.json({ message: '바코드 숫자를 다시 확인해 주세요.' }, 400);
    const code = raw.length === 12 ? `0${raw}` : raw;
    const repository = getRepository(c.env.DB);
    const product = await repository.findByBarcode(code);
    if (!product) return c.json({ message: '아직 등록되지 않은 상품입니다. 원재료명을 촬영해 주세요.' }, 404);
    return c.json({ product, alternatives: await repository.findByIds(product.cleanAlternativeIds) });
  })
  .get('/search', async (c) => {
    const q = (c.req.query('q') ?? '').slice(0, 40);
    return c.json({ products: await getRepository(c.env.DB).searchProducts(q) });
  });
