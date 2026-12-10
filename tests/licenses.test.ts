// 오픈소스 라이선스 고지(public/licenses.txt)가 지금 의존성과 맞는지 본다.
// 실패하면 node scripts/make-licenses.mjs를 다시 실행한다.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const text = readFileSync(new URL('../public/licenses.txt', import.meta.url), 'utf8');
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { dependencies: Record<string, string> };
const version = (name: string) => (JSON.parse(readFileSync(new URL(`../node_modules/${name}/package.json`, import.meta.url), 'utf8')) as { version: string }).version;

describe('오픈소스 라이선스 고지', () => {
  it.each([...Object.keys(pkg.dependencies), 'scheduler', '@tanstack/query-core'])('%s의 지금 버전이 들어 있다', (name) => {
    expect(text).toContain(`${name}@${version(name)} (`);
  });
  it('Apache-2.0 전문과 글꼴 라이선스(OFL)가 들어 있다', () => {
    expect(text).toContain('Apache License');
    expect(text).toContain('Pretendard 1.3.9 (SIL Open Font License 1.1)');
    expect(text).toContain('SIL OPEN FONT LICENSE');
  });
});
