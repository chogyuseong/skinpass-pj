// 색과 움직임의 바탕(2026-12-25 살아 움직이는 화면): 살구빛 바탕과 자두색 버튼, 등급 색의 대비, 움직임 줄이기.
// 함께 볼 코드: src/client/index.css, index.html, public/manifest.webmanifest, public/404.html
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync('src/client/index.css', 'utf8');
const token = (name: string) => {
  const value = new RegExp(`--color-${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`).exec(css)?.[1];
  if (!value) throw new Error(`토큰 --color-${name}이 없습니다`);
  return value.toLowerCase();
};

// WCAG 상대 휘도와 대비
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
};

describe('색 토큰', () => {
  it('정한 값을 쓴다', () => {
    const expected: Record<string, string> = {
      canvas: '#fff7f1', page: '#fbeee5', 'brand-tint': '#fde8dc', hairline: '#f3dfd3',
      ink: '#2a1722', 'ink-secondary': '#5c4753', 'ink-muted': '#735c67', brand: '#5b1f3f',
      clean: '#1c7350', moderate: '#2f5fb3', caution: '#a94e08', high: '#b2362f',
      'clean-tint': '#f1f2ec', 'clean-line': '#b0cec2', 'moderate-tint': '#f3f1f2', 'moderate-line': '#b6c7e4',
      'caution-tint': '#faf0e8', 'caution-line': '#e1c1a9', 'high-tint': '#faeeea', 'high-line': '#e4b9b6',
      drop: '#ff9e78', 'drop-deep': '#f58a63',
    };
    for (const [name, value] of Object.entries(expected)) expect([name, token(name)]).toEqual([name, value]);
  });

  it('글자 색은 흰 카드·바탕·연한 살구 위에서 4.5를 넘는다', () => {
    for (const fg of ['ink', 'ink-secondary', 'ink-muted', 'clean', 'moderate', 'caution', 'high']) {
      for (const bg of ['surface', 'canvas', 'brand-tint']) {
        expect([fg, bg, contrast(token(fg), token(bg)) >= 4.5]).toEqual([fg, bg, true]);
      }
    }
  });

  it('등급 색은 자기 tint 위에서도 4.5를 넘고, 흰 글자는 brand 위에서 4.5를 넘는다', () => {
    for (const grade of ['clean', 'moderate', 'caution', 'high']) expect([grade, contrast(token(grade), token(`${grade}-tint`)) >= 4.5]).toEqual([grade, true]);
    expect(contrast('#ffffff', token('brand'))).toBeGreaterThanOrEqual(4.5);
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
  it('index.html, manifest, 404 화면에 옛 흑백 색이 남지 않는다', () => {
    for (const file of ['index.html', 'public/manifest.webmanifest', 'public/404.html']) {
      const text = readFileSync(file, 'utf8').toLowerCase();
      expect([file, text.includes('#f7f7f5'), text.includes('#18181b')]).toEqual([file, false, false]);
    }
  });
});
