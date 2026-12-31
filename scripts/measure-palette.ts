/**
 * 색 토큰(src/client/index.css)을 재서 기준을 지키는지 표로 보인다. 어기는 것이 있으면 종료 코드 1로 끝난다.
 * 사용법: node scripts/measure-palette.ts
 *
 * 왜 재는가(2026-12-25, 사용자가 "과학적으로 측정해서 정하라"고 함):
 * - 한국인 볼 피부색 실측값의 색상각(OKLCH)은 평균 50.4도로 caution(49도)과 거의 같다. 살구·산호를 진하게 쓰면 경고색으로 읽힌다.
 *   그래서 처음에는 피부색 색상각을 옅은 바탕에만 쓰고 브랜드를 장밋빛(약 350도)으로 두었다. 2026-12-31에 스킨케어 판매 페이지를 재서
 *   바탕·글자·버튼은 무채색, 색은 물방울에만(잰 중앙값인 243도 근처) 쓰는 것으로 바꿨다(docs/색상근거.md).
 * - 브랜드와 물방울이 판정 색(clean·moderate·caution·high)과 헷갈리면 "먹어도 된다/안 된다"로 읽힐 수 있다.
 *   색상각 차이와, 네 가지 색각(보통·적색약·녹색약·청황색약, Machado 2009 모의 심도 1.0)에서의 CIEDE2000 색차로 잰다.
 * - 글자 대비는 WCAG 2.x 상대 휘도 대비로 잰다.
 *
 * 쓰는 계산
 * - OKLCH: Björn Ottosson의 OKLab(2020)을 극좌표로. [L, C, H(도)]
 * - CIEDE2000: Sharma 외(2005)의 식. sRGB → XYZ(D65) → CIELAB
 * - 색각 모의: Machado, Oliveira, Fernandes(2009)의 심도 1.0 행렬을 선형 sRGB에 곱한다
 * 확인할 테스트: tests/theme.test.ts(같은 함수로 기준을 확인한다)
 */

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

type Rgb = [number, number, number];

const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gam = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/** '#rrggbb'를 선형 sRGB(0~1)로 */
export function hexToLinear(hex: string): Rgb {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
  return [r!, g!, b!];
}

/** 선형 sRGB를 '#rrggbb'로. 범위를 벗어난 값은 자른다. */
export function linearToHex(c: Rgb): string {
  return `#${c.map((v) => Math.round(Math.min(1, Math.max(0, gam(Math.max(0, v)))) * 255).toString(16).padStart(2, '0')).join('')}`;
}

/** OKLCH [밝기 L(0~1), 채도 C, 색상각 H(도)] */
export function oklch(hex: string): [number, number, number] {
  const [r, g, b] = hexToLinear(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(a, B), ((Math.atan2(B, a) * 180) / Math.PI + 360) % 360];
}

/** 두 색상각의 차이(0~180도) */
export function hueDistance(a: number, b: number): number {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

/** 색각 이상 모의 행렬(Machado 2009, 심도 1.0). normal은 그대로. */
export const VISION = {
  normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
} as const satisfies Record<string, readonly (readonly [number, number, number])[]>;
export type Vision = keyof typeof VISION;

/** 그 색각을 가진 사람에게 보이는 색 */
export function simulate(hex: string, vision: Vision): string {
  const c = hexToLinear(hex);
  const out = VISION[vision].map((row) => row[0] * c[0] + row[1] * c[1] + row[2] * c[2]);
  return linearToHex([out[0]!, out[1]!, out[2]!]);
}

/** CIELAB(D65) */
export function lab(hex: string): [number, number, number] {
  const [r, g, b] = hexToLinear(hex);
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  const x = f((0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / 0.95047);
  const y = f(0.2126729 * r + 0.7151522 * g + 0.072175 * b);
  const z = f((0.0193339 * r + 0.119192 * g + 0.9503041 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** CIEDE2000 색차. 검정과 흰색은 100, 같은 색은 0. */
export function deltaE2000(hex1: string, hex2: string): number {
  const [L1, a1, b1] = lab(hex1);
  const [L2, a2, b2] = lab(hex2);
  const R = Math.PI / 180;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cm = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cm ** 7 / (Cm ** 7 + 25 ** 7)));
  const A1 = a1 * (1 + G), A2 = a2 * (1 + G);
  const c1 = Math.hypot(A1, b1), c2 = Math.hypot(A2, b2);
  const hue = (a: number, b: number) => (a || b ? (Math.atan2(b, a) / R + 360) % 360 : 0);
  const h1 = hue(A1, b1), h2 = hue(A2, b2);
  let dh = h2 - h1;
  if (c1 * c2 === 0) dh = 0;
  else if (dh > 180) dh -= 360;
  else if (dh < -180) dh += 360;
  const dL = L2 - L1, dC = c2 - c1, dH = 2 * Math.sqrt(c1 * c2) * Math.sin((dh / 2) * R);
  const Lm = (L1 + L2) / 2, cm = (c1 + c2) / 2;
  let hm = h1 + h2;
  if (c1 * c2 !== 0) hm = Math.abs(h1 - h2) <= 180 ? hm / 2 : (hm < 360 ? hm + 360 : hm - 360) / 2;
  const T = 1 - 0.17 * Math.cos((hm - 30) * R) + 0.24 * Math.cos(2 * hm * R) + 0.32 * Math.cos((3 * hm + 6) * R) - 0.2 * Math.cos((4 * hm - 63) * R);
  const Rt = -Math.sin(60 * Math.exp(-(((hm - 275) / 25) ** 2)) * R) * 2 * Math.sqrt(cm ** 7 / (cm ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lm - 50) ** 2) / Math.sqrt(20 + (Lm - 50) ** 2), Sc = 1 + 0.045 * cm, Sh = 1 + 0.015 * cm * T;
  return Math.sqrt((dL / Sl) ** 2 + (dC / Sc) ** 2 + (dH / Sh) ** 2 + Rt * (dC / Sc) * (dH / Sh));
}

/** WCAG 2.x 대비 */
export function contrast(a: string, b: string): number {
  const Y = (h: string) => { const c = hexToLinear(h); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const [x, y] = [Y(a), Y(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
}

export const GRADES = ['clean', 'moderate', 'caution', 'high'] as const;

/** 네 색각 모두에서 네 등급 색과의 CIEDE2000 중 가장 작은 값과 그때의 등급·색각 */
export function minGradeDelta(hex: string, tokens: Record<string, string>): { delta: number; grade: string; vision: Vision } {
  let best = { delta: Infinity, grade: '', vision: 'normal' as Vision };
  for (const vision of Object.keys(VISION) as Vision[]) {
    for (const grade of GRADES) {
      const delta = deltaE2000(simulate(hex, vision), simulate(tokens[grade]!, vision));
      if (delta < best.delta) best = { delta, grade, vision };
    }
  }
  return best;
}

/** index.css의 --color-이름: #rrggbb 를 모두 읽는다(소문자로). */
export function readTokens(css = readFileSync(new URL('../src/client/index.css', import.meta.url), 'utf8')): Record<string, string> {
  const tokens: Record<string, string> = {};
  for (const [, name, value] of css.matchAll(/--color-([a-z-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) tokens[name!] = value!.toLowerCase();
  return tokens;
}

/** 바탕·글자·버튼의 채도 상한(OKLCH C). 바탕에 색이 돌면 판정 색의 옅은 바탕과 헷갈린다. */
export const NEUTRAL_CHROMA = 0.01;

/** 민감·장벽 케어 브랜드 여섯 곳의 파랑 계열 색상각 중앙값(OKLCH, docs/색상근거.md). 물방울은 이 근처의 옅은 색이다. */
export const ACCENT_HUE = 243;

/** 지켜야 할 대비 조합 [글자, 바탕, 최소 대비] */
export const CONTRAST_PAIRS: [string, string, number][] = [
  ...['ink', 'ink-secondary', 'ink-muted', ...GRADES].flatMap((fg) => ['surface', 'canvas', 'brand-tint'].map((bg): [string, string, number] => [fg, bg, 4.5])),
  ...GRADES.map((g): [string, string, number] => [g, `${g}-tint`, 4.5]),
  ...['ink', 'ink-secondary', 'ink-muted', 'high'].map((fg): [string, string, number] => [fg, 'sky', 4.5]),
  ['white', 'brand', 4.5],
  ['drop-line', 'canvas', 3],
];

export interface Check { name: string; value: string; limit: string; ok: boolean }

/** 기준 전부를 잰다 */
export function measure(tokens: Record<string, string> = readTokens()): Check[] {
  const color = (name: string) => (name === 'white' ? '#ffffff' : tokens[name] ?? '');
  const checks: Check[] = [];
  for (const [name, minDelta] of [['brand', 20], ['drop', 25], ['drop-deep', 25], ['drop-line', 15]] as const) {
    const d = minGradeDelta(color(name), tokens);
    checks.push({ name: `${name} 등급 색과 CIEDE2000(네 색각 최소)`, value: `${d.delta.toFixed(1)} (${d.grade}, ${d.vision})`, limit: `${minDelta} 이상`, ok: d.delta >= minDelta });
  }
  for (const name of ['sky', 'drop', 'drop-deep']) {
    const off = hueDistance(oklch(color(name))[2], ACCENT_HUE);
    checks.push({ name: `${name} 잰 하늘색(${ACCENT_HUE}도)과의 차이`, value: `${off.toFixed(1)}도`, limit: '10도 안', ok: off <= 10 });
  }
  for (const name of ['canvas', 'page', 'brand', 'brand-tint', 'ink', 'hairline']) {
    const [, c] = oklch(color(name));
    checks.push({ name: `${name} 채도(OKLCH C)`, value: c.toFixed(4), limit: `${NEUTRAL_CHROMA} 이하`, ok: c <= NEUTRAL_CHROMA });
  }
  for (const [fg, bg, min] of CONTRAST_PAIRS) {
    const r = contrast(color(fg), color(bg));
    checks.push({ name: `대비 ${fg} / ${bg}`, value: r.toFixed(2), limit: `${min} 이상`, ok: r >= min });
  }
  return checks;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const checks = measure();
  console.table(checks.map((c) => ({ 기준: c.name, 값: c.value, 한계: c.limit, 통과: c.ok ? '예' : '아니오' })));
  const failed = checks.filter((c) => !c.ok);
  console.log(failed.length === 0 ? `기준 ${checks.length}개 모두 통과` : `기준 ${failed.length}개를 어겼습니다`);
  process.exitCode = failed.length === 0 ? 0 : 1;
}
