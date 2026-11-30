import { FRANCHISE_MENUS, PRODUCTS } from '../src/shared/data/seedData.ts';

export const literal = (value: unknown): string => {
  if (value === null) return 'NULL';
  if (typeof value === 'number') return String(value);
  const text = Array.isArray(value) ? JSON.stringify(value) : String(value);
  return `'${text.replaceAll("'", "''")}'`;
};
const snake = (key: string) => key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

function insert(table: string, rows: readonly object[]): string {
  return rows
    .map((row) => {
      const entries = Object.entries(row).sort(([a], [b]) => a.localeCompare(b));
      return `INSERT OR REPLACE INTO ${table} (${entries.map(([k]) => snake(k)).join(', ')}) VALUES (${entries.map(([, v]) => literal(v)).join(', ')});`;
    })
    .join('\n');
}

export const buildSeedSql = () =>
  `-- npm run seed:generate 로 생성됩니다. 직접 수정하지 마세요.\n${insert('products', PRODUCTS)}\n${insert('franchise_menus', FRANCHISE_MENUS)}\n`;
