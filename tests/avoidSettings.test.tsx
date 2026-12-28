// @vitest-environment jsdom
// 내가 피하는 것의 설정(프로필)과 바코드·검색 결과 창의 알림(2026-12-28 음식 사진, 계획 Task 4).
// 함께 볼 코드: src/client/components/profile/AvoidSettings.tsx, src/client/components/ui/AvoidNotice.tsx
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProfileView } from '../src/client/components/profile/ProfileView.tsx';
import { ResultDrawer } from '../src/client/components/result/ResultDrawer.tsx';
import { useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';
import { PRODUCTS } from '../src/shared/data/seedData.ts';
import { toPayload } from '../src/shared/engine/productAnalysis.ts';

const store = () => useSkinPassStore.getState();
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
  localStorage.clear();
  store().resetAll();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const settings = () => screen.getByRole('region', { name: '피하는 것' });

describe('피하는 것 설정', () => {
  it('고르기, 직접 쓰기, 지우기', () => {
    render(<ProfileView />);
    expect(within(settings()).getByText('고른 것이 재료에 보이면 결과 맨 위에 알려 드립니다. 찾지 못했다고 없는 것은 아닙니다. 알레르기가 있으면 포장지를 꼭 확인하세요.')).toBeTruthy();
    const nuts = within(settings()).getByRole('button', { name: '견과류·땅콩' });
    expect(within(settings()).getAllByRole('button', { pressed: false }).length).toBeGreaterThanOrEqual(7);
    fireEvent.click(nuts);
    expect(nuts.getAttribute('aria-pressed')).toBe('true');
    expect(store().avoids.presets).toEqual(['nuts']);
    fireEvent.click(nuts);
    expect(store().avoids.presets).toEqual([]);
    fireEvent.change(within(settings()).getByRole('textbox', { name: '피할 낱말' }), { target: { value: ' 고수 ' } });
    fireEvent.click(within(settings()).getByRole('button', { name: '더하기' }));
    expect(store().avoids.words).toEqual(['고수']);
    expect((within(settings()).getByRole('textbox', { name: '피할 낱말' }) as HTMLInputElement).value).toBe('');
    fireEvent.click(within(settings()).getByRole('button', { name: '고수 지우기' }));
    expect(store().avoids.words).toEqual([]);
  });

  it('11번째 낱말과 이미 있는 낱말은 받지 않고 이유를 알린다', () => {
    store().setAvoids({ presets: [], words: Array.from({ length: 10 }, (_, i) => `낱말${i}`) });
    render(<ProfileView />);
    const input = within(settings()).getByRole('textbox', { name: '피할 낱말' });
    fireEvent.change(input, { target: { value: '오이' } });
    fireEvent.click(within(settings()).getByRole('button', { name: '더하기' }));
    expect(within(settings()).getByRole('alert').textContent).toBe('낱말은 10개까지 더할 수 있습니다.');
    expect(store().avoids.words).toHaveLength(10);
    fireEvent.click(within(settings()).getByRole('button', { name: '낱말0 지우기' }));
    fireEvent.change(input, { target: { value: '낱말1' } });
    fireEvent.click(within(settings()).getByRole('button', { name: '더하기' }));
    expect(within(settings()).getByRole('alert').textContent).toBe('이미 더한 낱말입니다.');
    expect((input as HTMLInputElement).maxLength).toBe(10);
  });

  it('누르는 곳은 줄을 바꿔 쌓이고 서로 붙지 않는다', () => {
    render(<ProfileView />);
    const row = within(settings()).getByRole('button', { name: '견과류·땅콩' }).parentElement!;
    expect(row.className).toMatch(/flex-wrap/);
    expect(row.className).toMatch(/gap-/);
  });

  it('개인정보 안내에 피하는 것과 사진 보내기 동의를 적는다', () => {
    render(<ProfileView />);
    fireEvent.click(screen.getByRole('button', { name: '개인정보 안내' }));
    const text = within(screen.getByRole('dialog')).getByRole('article').textContent!;
    expect(text).toContain('피하는 것');
    expect(text).toContain('음식 사진을 보내는 데 동의했는지(업체 이름과 시각)');
    expect(text).toContain('바코드를 읽는 카메라 영상은 이 기기 밖으로 보내지 않습니다.');
  });
});

describe('결과 창의 알림', () => {
  const mocha = PRODUCTS.find((p) => p.id === 'p-maxim-mocha')!;
  const open = () => render(<ResultDrawer inspection={{ key: mocha.id, payload: toPayload(mocha), alternatives: [], sourceNote: null, freshness: null, product: mocha, byBarcode: false }} trigger={null} onClose={() => {}} onLogged={() => {}} onProduct={() => {}} />);

  it('찾으면 무엇이 들었는지 알린다', () => {
    store().setAvoids({ presets: ['caffeine'], words: [] });
    open();
    expect(screen.getByText('피하는 것이 들어 있습니다: 카페인(커피)')).toBeTruthy();
  });

  it('못 찾으면 없다는 뜻이 아니라고 작게 알린다', () => {
    store().setAvoids({ presets: ['nuts'], words: ['고수'] });
    open();
    expect(screen.getByText('고른 것(견과류·땅콩, 고수)은 찾지 못했습니다. 없다는 뜻이 아닙니다.')).toBeTruthy();
  });

  it('고르지 않았으면 아무것도 없다', () => {
    open();
    expect(screen.queryByText(/피하는 것이|고른 것/)).toBeNull();
  });
});
