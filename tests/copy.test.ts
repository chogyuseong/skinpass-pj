import { globSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const files = globSync('{src/**/*.{ts,tsx},index.html,public/*.webmanifest}');
it('이모지가 없다', () => {
  expect(files.length).toBeGreaterThan(20);
  for (const f of files) expect([f, readFileSync(f, 'utf8').match(/\p{Extended_Pictographic}/u)?.[0]]).toEqual([f, undefined]);
});
it('불안을 주는 표현이 화면에 없다', () => {
  for (const f of files.filter((x) => x.startsWith('src/client') || x.includes('seedData') || x.includes('skinLoadEngine'))) {
    const visible = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    expect([f, /타격|폭탄|절대 먹|먹으면 안|망가|독소/.exec(visible)?.[0]]).toEqual([f, undefined]);
  }
});
it('개발용 문구가 화면에 없다', () => {
  for (const f of files) expect([f, /Mock Mode|Test API|Lorem ipsum|Phase \d/i.exec(readFileSync(f, 'utf8'))?.[0]]).toEqual([f, undefined]);
});
