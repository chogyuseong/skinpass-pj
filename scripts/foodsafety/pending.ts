import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { ReviewItem } from './review.ts';

export function writePending(file: string, items: readonly ReviewItem[]): void {
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(items, null, 2)}\n`);
  renameSync(temp, file);
}

export const readPending = (file: string): ReviewItem[] =>
  existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as ReviewItem[]) : [];

/** 쓰기 직전에 다시 읽어, 그사이 사람이 고친 내용을 지우지 않는다. 이미 있는 바코드면 false. */
export function appendItem(file: string, item: ReviewItem): boolean {
  const items = readPending(file);
  if (items.some((i) => i.barcode === item.barcode)) return false;
  writePending(file, [...items, item]);
  return true;
}
