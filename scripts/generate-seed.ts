/**
 * 사용법: npm run seed:generate
 */

import { writeFileSync } from 'node:fs';
import { buildSeedSql } from './seedSql.ts';

writeFileSync(new URL('../db/seed.sql', import.meta.url), buildSeedSql());
