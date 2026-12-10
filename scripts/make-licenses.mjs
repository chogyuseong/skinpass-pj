// 오픈소스 라이선스 고지 파일(public/licenses.txt)을 만든다: node scripts/make-licenses.mjs
// 앱과 서버에 들어가는 패키지(package.json의 dependencies와, 그 안에서 화면 파일에 함께 들어가는 패키지)와
// 앱에 넣은 글꼴(src/client/fonts/pretendard)의 라이선스 전문을 모은다.
// @zxing/library(Apache-2.0)와 Pretendard(SIL OFL 1.1)는 배포할 때 고지를 함께 두어야 한다.
// 의존성을 더하거나 버전을 올리면 다시 실행한다. 빠뜨리면 tests/licenses.test.ts가 실패한다.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

// 화면 파일에 함께 들어가지만 package.json에는 직접 없는 패키지
export const BUNDLED_EXTRA = ['scheduler', '@tanstack/query-core'];

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const names = [...Object.keys(pkg.dependencies), ...BUNDLED_EXTRA].sort();
const parts = names.map((name) => {
  const dir = `node_modules/${name}`;
  const meta = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8'));
  const file = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
  if (!file) throw new Error(`${name}: 라이선스 파일이 없습니다`);
  return `${name}@${meta.version} (${meta.license})\n\n${readFileSync(`${dir}/${file}`, 'utf8').trim()}`;
});
const font = `Pretendard 1.3.9 (SIL Open Font License 1.1)\n\n${readFileSync('src/client/fonts/pretendard/LICENSE.txt', 'utf8').trim()}`;
const line = '\n\n' + '='.repeat(72) + '\n\n';
writeFileSync('public/licenses.txt', `스킨패스에 쓰인 오픈소스 소프트웨어와 글꼴의 라이선스입니다.\n이 파일은 scripts/make-licenses.mjs로 만듭니다.${line}${[...parts, font].join(line)}\n`);
console.log(`public/licenses.txt: ${names.length}개 패키지와 글꼴 1개`);
