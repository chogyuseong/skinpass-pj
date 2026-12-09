// 홈 화면 아이콘(public/icon-192.png, icon-512.png)을 로고(src/client/components/ui/Logo.tsx)와 같은 모양으로 만든다.
// 실행: node scripts/make-icons.mjs  (sharp는 다른 패키지가 함께 설치한 것을 쓴다)
// 아이콘은 꽉 찬 사각형이다. 기기가 모서리를 둥글게 자르고, maskable 안전 영역(가운데 80%) 안에 표시가 들어간다.
import sharp from 'sharp';

const BRAND = '#18181b'; // src/client/index.css의 --color-brand
const PATHS = ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z', 'm9 12 2 2 4-4']; // Logo.tsx의 MARK_PATHS

// 방패(24칸)를 아이콘 가운데 50% 크기로 놓는다.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96">
<rect width="96" height="96" fill="${BRAND}"/>
<g transform="translate(24 24) scale(2)" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
${PATHS.map((d) => `<path d="${d}"/>`).join('')}
</g>
</svg>`;

for (const size of [192, 512]) {
  await sharp(Buffer.from(svg), { density: (72 * size) / 96 }).resize(size, size).png().toFile(`public/icon-${size}.png`);
  console.log(`public/icon-${size}.png`);
}
