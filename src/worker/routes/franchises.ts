/**
 * 카페·외식 메뉴 조회 API.
 */

import { Hono } from 'hono';
import { z } from 'zod';
import { FRANCHISE_CATEGORIES } from '../../shared/types/domain.ts';
import type { Env } from '../env.ts';
import { getRepository } from '../repository/index.ts';

const querySchema = z.object({
  q: z.string().max(40).default(''),
  category: z.enum(FRANCHISE_CATEGORIES).optional(),
  trapsOnly: z.enum(['true', 'false']).default('false'),
});

export const franchises = new Hono<{ Bindings: Env }>().get('/', async (c) => {
  const query = querySchema.safeParse(c.req.query());
  if (!query.success) return c.json({ message: '검색 조건을 다시 확인해 주세요.' }, 400);
  const { q, category, trapsOnly } = query.data;
  const menus = await getRepository(c.env.DB).listMenus({ q, category: category ?? null, trapsOnly: trapsOnly === 'true' });
  return c.json({ menus });
});
