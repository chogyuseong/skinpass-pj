// 색과 움직임의 바탕(2026-12-25 살아 움직이는 화면): 옅은 살갗빛 바탕과 장밋빛 자두색 버튼, 등급 색의 대비, 움직임 줄이기.
// 색 기준은 재서 정했다. 잰 방법과 이유는 scripts/measure-palette.ts의 머리 주석에 있고, 여기서는 같은 함수로 확인한다.
// 함께 볼 코드: src/client/index.css, index.html, public/manifest.webmanifest, public/404.html
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONTRAST_PAIRS, GRADES, SKIN_HUE, contrast, deltaE2000, hueDistance, measure, minGradeDelta, oklch, readTokens } from '../scripts/measure-palette.ts';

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
      canvas: '#fef8f4', page: '#f8eee8', hairline: '#eaddd5', 'brand-tint': '#f8e6ed',
      ink: '#2a1722', 'ink-secondary': '#5b4651', 'ink-muted': '#6f5864', brand: '#54183e',
      drop: '#f1b7d1', 'drop-deep': '#e58fb8', 'drop-line': '#622344',
      clean: '#1c7350', moderate: '#2f5fb3', caution: '#a94e08', high: '#b2362f',
      'clean-tint': '#f1f2ec', 'clean-line': '#b0cec2', 'moderate-tint': '#f3f1f2', 'moderate-line': '#b6c7e4',
      'caution-tint': '#faf0e8', 'caution-line': '#e1c1a9', 'high-tint': '#faeeea', 'high-line': '#e4b9b6',
    };
    for (const [name, value] of Object.entries(expected)) expect([name, color(name)]).toEqual([name, value]);
  });

  it('brand와 물방울은 판정 색과 색상각이 30도 이상 떨어지고, 네 가지 색각 모두에서 헷갈리지 않는다', () => {
    for (const [name, min] of [['brand', 20], ['drop', 20], ['drop-deep', 20], ['drop-line', 15]] as const) {
      const hue = oklch(color(name))[2];
      for (const grade of GRADES) expect([name, grade, hueDistance(hue, oklch(color(grade))[2]) >= 30]).toEqual([name, grade, true]);
      const nearest = minGradeDelta(color(name), tokens);
      expect([name, nearest.grade, nearest.vision, nearest.delta >= min]).toEqual([name, nearest.grade, nearest.vision, true]);
    }
  });

  it('바탕(canvas, page)은 피부색 색상각 근처의 아주 옅은 색이다', () => {
    for (const name of ['canvas', 'page']) {
      const [, chroma, hue] = oklch(color(name));
      expect([name, hueDistance(hue, SKIN_HUE) <= 10, chroma <= 0.02]).toEqual([name, true, true]);
    }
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
  it('index.html, manifest, 404 화면에 옛 흑백 색이 남지 않고 새 바탕색을 쓴다', () => {
    for (const file of ['index.html', 'public/manifest.webmanifest', 'public/404.html']) {
      const text = readFileSync(file, 'utf8').toLowerCase();
      expect([file, text.includes('#f7f7f5'), text.includes('#18181b'), text.includes(color('canvas'))]).toEqual([file, false, false, true]);
    }
  });
});
