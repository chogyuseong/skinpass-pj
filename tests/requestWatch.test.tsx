// @vitest-environment jsdom
// 등록 요청한 상품이 등록되면 알리기(고객 불편 분석 1번): 요청한 바코드를 기기에 남겨 두고, 하루 한 번 앱을 열 때 확인한다.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UnknownProductSheet } from '../src/client/components/scanner/UnknownProductSheet.tsx';
import { ApiError, type BarcodeResult } from '../src/client/lib/api.ts';
import { dayKey } from '../src/client/lib/format.ts';
import { MAX_CHECKS_PER_DAY, REQUEST_KEEP_DAYS, checkRequests } from '../src/client/lib/requestWatch.ts';
import { readRequests, useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';
import { PRODUCTS } from '../src/shared/data/seedData.ts';

const store = () => useSkinPassStore.getState();
const product = PRODUCTS.find((p) => p.barcode)!;
const found = (code: string): BarcodeResult => ({ code, hit: { product: { ...product, barcode: code }, alternatives: [] }, refresh: null });
const notFound = () => Promise.reject(new ApiError(404, '없음'));
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  localStorage.clear();
  store().resetAll();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('요청 저장', () => {
  it('같은 바코드는 한 번만 남긴다', () => {
    store().addRequest('8801000000001');
    store().addRequest('8801000000001');
    expect(store().requests.map((r) => r.code)).toEqual(['8801000000001']);
  });
  it('기기에 저장한다', () => {
    store().addRequest('8801000000001');
    expect(JSON.parse(localStorage.getItem('skinpass')!).state.requests[0].code).toBe('8801000000001');
  });
  it('최근 20개만 남긴다', () => {
    for (let i = 0; i < 25; i++) store().addRequest(`88010000000${String(i).padStart(2, '0')}`);
    expect(store().requests).toHaveLength(20);
  });
  it('예전 저장값이나 잘못된 값은 비운다', () => {
    expect(readRequests({})).toEqual([]);
    expect(readRequests({ requests: [{ code: 1 }, { code: '8801000000001', at: daysAgo(1) }] })).toEqual([{ code: '8801000000001', at: expect.any(String) }]);
  });
});

describe('하루 한 번 확인', () => {
  it('등록된 상품은 알리고 목록에서 뺀다. 아직이면 남긴다', async () => {
    store().addRequest('8801000000001');
    store().addRequest('8801000000002');
    const lookup = vi.fn((code: string) => (code === '8801000000001' ? Promise.resolve(found(code)) : notFound()));
    await checkRequests({ lookup });
    expect(store().requests.map((r) => r.code)).toEqual(['8801000000002']);
    expect(store().notice).toContain(product.name);
    expect(store().requestsCheckedOn).toBe(dayKey(new Date()));
  });
  it('같은 날에는 다시 묻지 않는다', async () => {
    store().addRequest('8801000000001');
    const lookup = vi.fn(notFound);
    await checkRequests({ lookup });
    await checkRequests({ lookup });
    expect(lookup).toHaveBeenCalledTimes(1);
  });
  it('연결 오류면 남겨 두고 알리지 않는다', async () => {
    store().addRequest('8801000000001');
    await checkRequests({ lookup: () => Promise.reject(new TypeError('offline')) });
    expect(store().requests).toHaveLength(1);
    expect(store().notice).toBeNull();
  });
  it('오래된 요청은 묻지 않고 지운다', async () => {
    useSkinPassStore.setState({ requests: [{ code: '8801000000001', at: daysAgo(REQUEST_KEEP_DAYS + 1) }] });
    const lookup = vi.fn(notFound);
    await checkRequests({ lookup });
    expect(lookup).not.toHaveBeenCalled();
    expect(store().requests).toEqual([]);
  });
  it('하루에 정해진 개수까지만 묻는다', async () => {
    for (let i = 0; i < MAX_CHECKS_PER_DAY + 3; i++) store().addRequest(`88010000000${String(i).padStart(2, '0')}`);
    const lookup = vi.fn(notFound);
    await checkRequests({ lookup });
    expect(lookup).toHaveBeenCalledTimes(MAX_CHECKS_PER_DAY);
  });
  it('21-5 하루에 다 묻지 못한 요청은 다음 날 먼저 묻는다(돌아가며 확인)', async () => {
    for (let i = 0; i < MAX_CHECKS_PER_DAY + 1; i++) store().addRequest(`88010000000${String(i).padStart(2, '0')}`);
    const asked: string[] = [];
    const lookup = vi.fn((code: string) => { asked.push(code); return notFound(); });
    await checkRequests({ lookup, now: new Date() });
    await checkRequests({ lookup, now: new Date(Date.now() + 86_400_000) });
    const last = `88010000000${String(MAX_CHECKS_PER_DAY).padStart(2, '0')}`;
    expect(asked.slice(0, MAX_CHECKS_PER_DAY)).not.toContain(last);
    expect(asked[MAX_CHECKS_PER_DAY]).toBe(last);
  });
  it('요청이 없으면 아무것도 하지 않는다', async () => {
    const lookup = vi.fn(notFound);
    await checkRequests({ lookup });
    expect(lookup).not.toHaveBeenCalled();
  });
});

describe('등록 요청 창', () => {
  it('요청을 보내면 기기에 남기고, 등록되면 알린다고 말한다', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } })));
    render(<UnknownProductSheet barcode="8801000000001" onClose={() => {}} onSearch={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: '등록 요청하기' }));
    await waitFor(() => expect(store().requests.map((r) => r.code)).toEqual(['8801000000001']));
    expect(screen.getByRole('status').textContent).toContain('등록되면');
  });
});
