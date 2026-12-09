// 홈 화면 아이콘(public/icon-192.png, icon-512.png)을 로고(src/client/components/ui/Logo.tsx)와 같은 모양으로 만든다.
// 실행: node scripts/make-icons.mjs  (sharp는 다른 패키지가 함께 설치한 것을 쓴다. 없으면 npx -y sharp-cli 등으로 대신한다)
// 아이콘은 꽉 찬 사각형이다. 기기가 모서리를 둥글게 자르고, maskable 안전 영역(가운데 80%) 안에 막대가 들어간다.
import sharp from 'sharp';

const BRAND = '#5b3cc4'; // src/client/index.css의 --color-brand
const BARS = [[17.5, 4, 30], [24.5, 2, 30], [29.5, 6, 30], [38.5, 2, 30], [43.5, 3, 30]]; // Logo.tsx의 MARK_BARS

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<rect width="64" height="64" fill="${BRAND}"/>
${BARS.map(([x, w, h]) => `<rect x="${x}" y="17" width="${w}" height="${h}" rx="1" fill="#fff"/>`).join('')}
</svg>`;

for (const size of [192, 512]) {
  await sharp(Buffer.from(svg), { density: (72 * size) / 64 }).resize(size, size).png().toFile(`public/icon-${size}.png`);
  console.log(`public/icon-${size}.png`);
}
