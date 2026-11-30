import { globSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const files = globSync('{src/**/*.{ts,tsx},index.html,public/*.webmanifest}');
it('이모지가 없다', () => {
  expect(files.length).toBeGreaterThan(20);
  for (const f of files) expect([f, readFileSync(f, 'utf8').match(/\p{Extended_Pictographic}/u)?.[0]]).toEqual([f, undefined]);
});
it('개발용 문구가 화면에 없다', () => {
  for (const f of files) expect([f, /Mock Mode|Test API|Lorem ipsum|Phase \d/i.exec(readFileSync(f, 'utf8'))?.[0]]).toEqual([f, undefined]);
});
