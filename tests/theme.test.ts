// 색과 움직임의 바탕(2026-12-25 살아 움직이는 화면): 무채색 바탕·버튼과 하늘색 물방울, 등급 색의 대비, 움직임 줄이기.
// 색 기준은 재서 정했다. 잰 방법과 이유는 scripts/measure-palette.ts의 머리 주석에 있고, 여기서는 같은 함수로 확인한다.
// 함께 볼 코드: src/client/index.css, index.html, public/manifest.webmanifest, public/404.html
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACCENT_HUE, CONTRAST_PAIRS, NEUTRAL_CHROMA, contrast, deltaE2000, hueDistance, measure, minGradeDelta, oklch, readTokens } from '../scripts/measure-palette.ts';

const css = readFileSync('src/client/index.css', 'utf8');
const tokens = readTokens(css);
const color = (name: string) => {
  if (name === 'white') return '#ffffff';
  const value = tokens[name];
  if (!value) throw new Error(`토큰 --color-${name}이 없습니다`);
  return value;
};

describe('색을 재는 함수', () => {
  it('CIEDE2000은 검정과 흰색이 100, 같은 색이 0이다', () => {
    expect(deltaE2000('#000000', '#ffffff')).toBeCloseTo(100, 3);
    expect(deltaE2000('#54183e', '#54183e')).toBe(0);
  });
  it('색상각 차이는 360도를 넘어 잰다', () => expect(hueDistance(350, 20)).toBe(30));
});

describe('색 토큰', () => {
  it('정한 값을 쓴다', () => {
    const expected: Record<string, string> = {
      canvas: '#f8f9fa', page: '#ebedef', hairline: '#e3e5e7', 'brand-tint': '#eef0f3',
      ink: '#17181a', 'ink-secondary': '#4b4d50', 'ink-muted': '#63666b', brand: '#17181a',
      drop: '#abd7fd', 'drop-deep': '#7fbef3', 'drop-line': '#21303c',
      clean: '#1c7350', moderate: '#2f5fb3', caution: '#a94e08', high: '#b2362f',
      'clean-tint': '#ebf7f0', 'clean-line': '#b0cec2', 'moderate-tint': '#eff4fc', 'moderate-line': '#b6c7e4',
      'caution-tint': '#fbf1ec', 'caution-line': '#e1c1a9', 'high-tint': '#fcf1ef', 'high-line': '#e4b9b6',
    };
    for (const [name, value] of Object.entries(expected)) expect([name, color(name)]).toEqual([name, value]);
  });

  // 색상각만 보면 하늘색은 moderate(파랑)와 가깝다. 사람이 느끼는 차이인 CIEDE2000으로 네 가지 색각 모두를 본다. 물방울은 훨씬 밝고 옅어 25 이상 떨어진다.
  it('brand와 물방울은 네 가지 색각 모두에서 판정 색과 헷갈리지 않는다', () => {
    for (const [name, min] of [['brand', 20], ['drop', 25], ['drop-deep', 25], ['drop-line', 15]] as const) {
      const nearest = minGradeDelta(color(name), tokens);
      expect([name, nearest.grade, nearest.vision, nearest.delta >= min]).toEqual([name, nearest.grade, nearest.vision, true]);
    }
  });

  it('바탕·글자·버튼은 무채색이고, 물방울과 배너 자리는 스킨케어 페이지에서 잰 하늘색이다(docs/색상근거.md)', () => {
    for (const name of ['canvas', 'page', 'brand', 'brand-tint', 'ink', 'hairline']) expect([name, oklch(color(name))[1] <= NEUTRAL_CHROMA]).toEqual([name, true]);
    for (const name of ['sky', 'drop', 'drop-deep']) expect([name, hueDistance(oklch(color(name))[2], ACCENT_HUE) <= 10]).toEqual([name, true]);
  });

  it('글자 대비: 글자 색은 흰 카드·바탕·brand-tint와 자기 tint 위에서 4.5, 흰 글자는 brand 위에서 4.5, 물방울 윤곽선은 바탕 위에서 3을 넘는다', () => {
    expect(CONTRAST_PAIRS.length).toBeGreaterThanOrEqual(27);
    for (const [fg, bg, min] of CONTRAST_PAIRS) expect([fg, bg, contrast(color(fg), color(bg)) >= min]).toEqual([fg, bg, true]);
  });

  it('측정 스크립트의 기준을 모두 통과한다', () => {
    expect(measure(tokens).filter((c) => !c.ok)).toEqual([]);
  });
});

describe('움직임', () => {
  it('움직임 줄이기에서는 반복 움직임을 끈다', () => {
    const block = /@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? '';
    expect(block).toMatch(/animation:\s*none/);
  });
  it('화면 반응에 쓰는 클래스가 있다', () => {
    for (const name of ['view-in', 'rise-in', 'fill-x', 'pop']) expect(css).toContain(`.${name}`);
  });
});

describe('앱 밖의 색', () => {
  it('index.html, manifest, 404 화면에 옛 색이 남지 않고 새 바탕색을 쓴다', () => {
    for (const file of ['index.html', 'public/manifest.webmanifest', 'public/404.html']) {
      const text = readFileSync(file, 'utf8').toLowerCase();
      expect([file, text.includes('#f7f7f5'), text.includes('#18181b'), text.includes('#fef8f4'), text.includes(color('canvas'))]).toEqual([file, false, false, false, true]);
    }
  });
});
