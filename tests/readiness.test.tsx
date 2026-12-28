// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, test, vi } from 'vitest';
import { ErrorBoundary } from '../src/client/components/ui/ErrorBoundary.tsx';
import { ProfileView } from '../src/client/components/profile/ProfileView.tsx';
import { buildBackup, mergeBackup, parseBackup } from '../src/client/lib/backup.ts';
import { appVersion, createReporter, toReport } from '../src/client/lib/errorReport.ts';
import { useSkinPassStore } from '../src/client/store/useSkinPassStore.ts';
import { DEFAULT_PROFILE, type ConsumptionLog } from '../src/shared/types/domain.ts';
import { NO_AVOIDS } from '../src/shared/engine/avoids.ts';

const store = () => useSkinPassStore.getState();
const AXES = { dairy: 29, sugar: 0, carb: 0, fat: 0 };
const log = (id: string, day = 1): ConsumptionLog => ({ id, name: '음식', consumedAt: `2026-11-0${day}T00:00:00.000Z`, axes: AXES, totalScore: 29 });
const state = (patch = {}) => ({ profile: DEFAULT_PROFILE, logs: [], checkins: [], recentProductIds: [], dairyBreak: null, dairyDays: [], avoids: NO_AVOIDS, ...patch });
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open'); };
  localStorage.clear();
  store().resetAll();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('기록 내보내기·가져오기', () => {
  it('내보낸 파일을 그대로 되살린다', () => {
    const data = state({ logs: [log('a')], checkins: [{ id: 'c', checkedAt: '2026-11-01T00:00:00.000Z', status: 'CLEAR' }] });
    expect(parseBackup(buildBackup(data))).toEqual(data);
  });
  test.each(['', '{', 'null', '[]', '{"app":"other"}', '{"app":"skinpass","version":99,"data":{}}', '{"app":"skinpass","version":1}'])('다른 파일 %j은 거절한다', (text) =>
    expect(parseBackup(text)).toBeNull());
  it('지금 기록을 지우지 않고 합치며 중복은 하나로 만든다', () => {
    const merged = mergeBackup(state({ logs: [log('a', 2)] }), state({ logs: [log('a', 2), log('b', 1)] }));
    expect(merged.logs.map((l) => l.id)).toEqual(['b', 'a']);
  });
  it('가져온 파일 안의 중복도 하나로 만든다', () =>
    expect(mergeBackup(state(), state({ logs: [log('a'), log('a')], checkins: [1, 2].map((i) => ({ id: `${i}`, checkedAt: '2026-11-01T01:00:00.000Z', status: 'CLEAR' })) }))).toMatchObject({ logs: [{ id: 'a' }], checkins: [{ id: '1' }] }));
  it('가져오기로 유제품 차단이 꺼지지 않는다', () => {
    const on = { ...DEFAULT_PROFILE, strictDairyFree: true, strictCrossContamination: true };
    expect(mergeBackup(state({ profile: on }), state()).profile).toEqual(on);
    expect(mergeBackup(state(), state({ profile: on })).profile).toMatchObject({ strictDairyFree: true, strictCrossContamination: true });
  });
  it('기록이 없는 새 기기에서는 파일의 피부 타입과 하루 한도를 쓴다(QA-08)', () => {
    const saved = { ...DEFAULT_PROFILE, skinType: 'OILY_ACNE' as const, dailyLoadBudget: 80 };
    expect(mergeBackup(state(), state({ profile: saved, logs: [log('a')] })).profile).toEqual(saved);
    // 차단 설정은 어느 쪽이든 켜져 있으면 켠다.
    const on = { ...DEFAULT_PROFILE, strictDairyFree: true };
    expect(mergeBackup(state({ profile: on }), state({ profile: saved })).profile).toEqual({ ...saved, strictDairyFree: true });
  });
  it('기록이 있는 기기에서는 지금 피부 타입과 하루 한도를 지킨다(QA-08)', () => {
    const mine = { ...DEFAULT_PROFILE, skinType: 'DRY_SENSITIVE' as const, dailyLoadBudget: 120 };
    const saved = { ...DEFAULT_PROFILE, skinType: 'OILY_ACNE' as const, dailyLoadBudget: 80 };
    expect(mergeBackup(state({ profile: mine, logs: [log('b')] }), state({ profile: saved })).profile).toEqual(mine);
    const checkin = { id: 'c', checkedAt: '2026-11-01T00:00:00.000Z', status: 'CLEAR' as const };
    expect(mergeBackup(state({ profile: mine, checkins: [checkin] }), state({ profile: saved })).profile).toEqual(mine);
  });
  it('같은 날 체크인은 지금 기기의 것을 남긴다', () => {
    const c = (id: string, status: string) => ({ id, checkedAt: '2026-11-01T01:00:00.000Z', status });
    expect(mergeBackup(state({ checkins: [c('1', 'CLEAR')] }), state({ checkins: [c('2', 'REDNESS')] })).checkins.map((x) => x.id)).toEqual(['1']);
  });
  it('화면에서 가져온다', async () => {
    render(<ProfileView />);
    const file = new File([buildBackup(state({ logs: [log('a')] }))], 'b.json', { type: 'application/json' });
    fireEvent.change(screen.getByLabelText('기록 파일 선택'), { target: { files: [file] } });
    await waitFor(() => expect(store().logs.map((l) => l.id)).toEqual(['a']));
    expect(store().toast?.message).toContain('가져왔습니다');
  });
  it('잘못된 파일은 기록을 건드리지 않고 알린다', async () => {
    store().addLog({ name: 'x', axes: AXES, totalScore: 29 });
    render(<ProfileView />);
    fireEvent.change(screen.getByLabelText('기록 파일 선택'), { target: { files: [new File(['{'], 'b.json')] } });
    await waitFor(() => expect(store().toast?.message).toContain('기록 파일이 아닙니다'));
    expect(store().logs).toHaveLength(1);
  });
  it('큰 파일은 읽지 않는다', async () => {
    render(<ProfileView />);
    const file = new File(['{}'], 'b.json');
    Object.defineProperty(file, 'size', { value: 6_000_000 });
    const text = vi.spyOn(file, 'text');
    fireEvent.change(screen.getByLabelText('기록 파일 선택'), { target: { files: [file] } });
    await waitFor(() => expect(store().toast?.message).toContain('기록 파일이 아닙니다'));
    expect(text).not.toHaveBeenCalled();
  });
});

describe('내 데이터의 버튼 배치', () => {
  // 한 줄에 이어 두면 폭에 따라 지우기 버튼이 링크에 붙는다(2026-12-28, iPhone 402px).
  it('모든 기록 지우기는 링크와 다른 줄에 있고 한 줄을 다 쓴다', () => {
    render(<ProfileView />);
    const links = screen.getByRole('button', { name: '개인정보 안내' }).parentElement!;
    const wipe = screen.getByRole('button', { name: '모든 기록 지우기' });
    expect(links.contains(screen.getByRole('link', { name: '오픈소스 라이선스' }))).toBe(true);
    expect(links.contains(wipe)).toBe(false);
    expect(links.className).toContain('flex');
    expect(wipe.className).toContain('w-full');
  });
});

describe('개인정보 안내', () => {
  it('저장하는 것과 보내는 것을 사실대로 알린다', () => {
    render(<ProfileView />);
    fireEvent.click(screen.getByRole('button', { name: '개인정보 안내' }));
    const text = within(screen.getByRole('dialog')).getByRole('article').textContent!;
    for (const word of ['포장지와 달라요', '이 기기', '등록 요청한 바코드', '알림 주소', '푸시 서비스', '바코드 숫자', '오류', 'Cloudflare', '모든 기록 지우기', 'Open Food Facts', '유제품을 먹었는지에 대한 답', '유제품 쉬기']) expect(text).toContain(word);
    // 음식 사진 모델이 비어 있는 동안에는 사진을 밖으로 보낸다는 말이 없다(2026-12-28, 업체는 모델을 켤 때 동의 창에서 밝힌다).
    // 저장하는 것의 "음식 사진을 보내는 데 동의했는지"는 동의를 기록한다는 말이라 빼고 본다.
    expect(text.replace('음식 사진을 보내는 데 동의했는지', '')).not.toMatch(/사진[^.]*(전송|보냅니다|보내)/);
    // 글꼴을 앱에 넣어 jsDelivr를 쓰지 않는다(src/client/fonts/pretendard/README.md).
    expect(text).not.toContain('jsDelivr');
  });
});

describe('오류 보고', () => {
  const at = (stack: string, name = 'TypeError', message = '비밀 메모 우유 알레르기') => Object.assign(new Error(message), { name, stack });
  it('메시지와 주소, 사용자 정보를 담지 않는다', () => {
    const report = toReport(at('TypeError: 비밀 메모\n    at f (https://x.example/assets/index-AbC_1.js?token=abc:10:25)'));
    expect(report).toEqual({ name: 'TypeError', source: 'index-AbC_1.js:10:25', via: 'error', kind: 'Error', tab: 'unknown', version: 'unknown' });
    expect(JSON.stringify(report)).not.toMatch(/비밀|우유|token/);
  });
  it('Safari 형식도 읽는다', () => expect(toReport(at('f@https://x.example/assets/index-A.js:3:4')).source).toBe('index-A.js:3:4'));
  it('다른 곳의 스크립트와 이상한 이름은 숨긴다', () =>
    expect(toReport(at('at chrome-extension://abc/inject.js:1:1', '내 이름 홍길동'))).toMatchObject({ name: 'Error', source: 'unknown' }));
  it('오류가 아닌 값은 값의 모양만 남긴다', () => {
    expect(toReport('문자열 우유')).toMatchObject({ name: 'Error', source: 'unknown', kind: 'string' });
    expect(JSON.stringify(toReport('문자열 우유'))).not.toContain('우유');
    expect(toReport(null).kind).toBe('null');
    expect(toReport(undefined, 'rejection')).toMatchObject({ kind: 'undefined', via: 'rejection' });
    expect(toReport(new Event('error')).kind).toBe('event');
    expect(toReport({ secret: '우유' }).kind).toBe('object');
  });
  it('오류 객체가 없으면 이벤트의 앱 파일 위치를 쓴다', () => {
    expect(toReport(null, 'error', undefined, { filename: 'https://x.example/assets/index-A.js', lineno: 7, colno: 9 }).source).toBe('index-A.js:7:9');
    expect(toReport(null, 'error', undefined, { filename: 'chrome-extension://abc/inject.js', lineno: 1, colno: 1 }).source).toBe('unknown');
  });
  it('탭과 앱 버전은 정해진 모양만 남긴다', () => {
    expect(toReport(new Error('a'), 'render', { tab: 'dining', version: 'index-A.js' })).toMatchObject({ via: 'render', tab: 'dining', version: 'index-A.js' });
    expect(toReport(new Error('a'), 'error', { tab: '우유', version: 'https://x/?q=1' })).toMatchObject({ tab: 'unknown', version: 'unknown' });
    expect(appVersion('https://x.example/assets/index-NzR5zP4t.js')).toBe('index-NzR5zP4t.js');
    expect(appVersion('http://localhost:5173/src/client/lib/errorReport.ts')).toBe('unknown');
  });
  it('같은 오류는 한 번, 한 번 열 때 최대 5개만 보낸다', () => {
    const send = vi.fn();
    const report = createReporter(send);
    for (let i = 0; i < 3; i++) report(at('at https://x/assets/a.js:1:1'));
    expect(send).toHaveBeenCalledTimes(1);
    for (let i = 2; i < 20; i++) report(at(`at https://x/assets/a.js:${i}:1`));
    expect(send).toHaveBeenCalledTimes(5);
  });
  it('보내기 실패가 다시 오류를 만들지 않는다', () => expect(() => createReporter(() => { throw new Error('x'); })(new Error('a'))).not.toThrow());
});

describe('오류 화면', () => {
  it('빈 화면 대신 복구 방법을 보여주고 기록을 지우지 않는다', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    store().addLog({ name: 'x', axes: AXES, totalScore: 29 });
    const Broken = () => { throw new TypeError('boom'); };
    const onError = vi.fn();
    render(<ErrorBoundary onError={onError}><Broken /></ErrorBoundary>);
    expect(screen.getByRole('alert').textContent).toContain('화면을 표시하지 못했습니다');
    expect(screen.getByRole('button', { name: '다시 열기' })).toBeTruthy();
    expect(screen.getByRole('alert').textContent).not.toContain('boom');
    expect(onError).toHaveBeenCalledOnce();
    expect(store().logs).toHaveLength(1);
  });
});
