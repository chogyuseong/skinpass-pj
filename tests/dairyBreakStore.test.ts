// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildBackup, mergeBackup, parseBackup } from '../src/client/lib/backup.ts';
import { dayKey } from '../src/client/lib/format.ts';
import * as usage from '../src/client/lib/usage.ts';
import { restore, useSkinPassStore, type Saved } from '../src/client/store/useSkinPassStore.ts';
import { DEFAULT_PROFILE } from '../src/shared/types/domain.ts';
import { NO_AVOIDS } from '../src/shared/engine/avoids.ts';

vi.mock('../src/client/lib/usage.ts', async (original) => ({ ...(await original<typeof usage>()), track: vi.fn() }));
const track = vi.mocked(usage.track);
const store = () => useSkinPassStore.getState();
const NOW = new Date(2027, 0, 20, 10);
/** 오늘에서 n일 전의 날짜 키 */
const ago = (n: number) => { const d = new Date(NOW); d.setDate(d.getDate() - n); return dayKey(d); };
const saved = () => JSON.parse(localStorage.getItem('skinpass')!).state;
const state = (patch: Partial<Saved> = {}): Saved => ({ profile: DEFAULT_PROFILE, logs: [], checkins: [], recentProductIds: [], dairyBreak: null, dairyDays: [], avoids: NO_AVOIDS, ...patch });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  localStorage.clear();
  store().resetAll();
  track.mockClear();
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('쉬기 시작과 그만두기', () => {
  it('시작하면 오늘이 시작일이고 기기에도 저장된다', () => {
    store().startBreak();
    expect(store().dairyBreak).toEqual({ startedOn: '2027-01-20' });
    expect(saved().dairyBreak).toEqual({ startedOn: '2027-01-20' });
    expect(track).toHaveBeenCalledWith('break_started');
  });

  it('그만두면 쉬기만 없어지고 답은 그대로다', () => {
    useSkinPassStore.setState({ dairyBreak: { startedOn: ago(10) } });
    store().answerDairy(ago(1), 'none');
    store().stopBreak();
    expect(store().dairyBreak).toBeNull();
    expect(store().dairyDays).toEqual([{ day: ago(1), answer: 'none' }]);
  });

  it('모든 기록 지우기는 둘 다 비운다', () => {
    useSkinPassStore.setState({ dairyBreak: { startedOn: ago(10) } });
    store().answerDairy(ago(1), 'ate');
    store().resetAll();
    expect(store().dairyBreak).toBeNull();
    expect(store().dairyDays).toEqual([]);
  });
});

describe('answerDairy', () => {
  it('쉬기 전이면 받지 않는다', () => {
    expect(store().answerDairy(ago(1), 'none')).toBe(false);
    expect(store().dairyDays).toEqual([]);
  });

  it('어제는 받고, 오늘·시작 전날·7일보다 앞선 날·57일째는 받지 않는다', () => {
    useSkinPassStore.setState({ dairyBreak: { startedOn: ago(5) } });
    for (const day of [ago(0), ago(6), ago(7)]) expect(store().answerDairy(day, 'none')).toBe(false);
    expect(store().dairyDays).toEqual([]);
    expect(track).not.toHaveBeenCalled();
    expect(store().answerDairy(ago(1), 'none')).toBe(true);
    expect(track).toHaveBeenCalledWith('dairy_saved');
    expect(saved().dairyDays).toEqual([{ day: ago(1), answer: 'none' }]);

    // 56일 전에 시작했으면 오늘이 57일째이고, 어제(56일째)는 받는다.
    useSkinPassStore.setState({ dairyBreak: { startedOn: ago(56) }, dairyDays: [] });
    expect(store().answerDairy(ago(1), 'none')).toBe(true);
    // 58일 전에 시작했으면 어제가 58일째, 그제가 57일째라 받지 않고, 56일째(사흘 전)는 받는다.
    useSkinPassStore.setState({ dairyBreak: { startedOn: ago(58) }, dairyDays: [] });
    expect(store().answerDairy(ago(1), 'none')).toBe(false);
    expect(store().answerDairy(ago(2), 'none')).toBe(false);
    expect(store().answerDairy(ago(3), 'none')).toBe(true);
  });

  it('7일 안의 지난 날은 받는다', () => {
    useSkinPassStore.setState({ dairyBreak: { startedOn: ago(30) } });
    expect(store().answerDairy(ago(6), 'little')).toBe(true);
    expect(store().answerDairy(ago(7), 'little')).toBe(false);
  });

  it('같은 날 다시 답하면 하나만 남고 바뀐다', () => {
    useSkinPassStore.setState({ dairyBreak: { startedOn: ago(10) } });
    store().answerDairy(ago(1), 'none');
    store().answerDairy(ago(2), 'ate');
    store().answerDairy(ago(1), 'little');
    expect(store().dairyDays).toEqual([{ day: ago(2), answer: 'ate' }, { day: ago(1), answer: 'little' }]);
  });

  it('다른 탭이 저장한 답을 덮어쓰지 않는다', () => {
    useSkinPassStore.setState({ dairyBreak: { startedOn: ago(10) } });
    store().answerDairy(ago(3), 'none');
    const other = saved();
    localStorage.setItem('skinpass', JSON.stringify({ state: { ...other, dairyDays: [...other.dairyDays, { day: ago(2), answer: 'ate' }] }, version: 1 }));
    store().answerDairy(ago(1), 'little');
    expect(saved().dairyDays).toEqual([{ day: ago(3), answer: 'none' }, { day: ago(2), answer: 'ate' }, { day: ago(1), answer: 'little' }]);
  });

  it('다른 탭에서 시작한 쉬기를 이어받아 답한다', () => {
    localStorage.setItem('skinpass', JSON.stringify({ state: { profile: DEFAULT_PROFILE, dairyBreak: { startedOn: ago(3) } }, version: 1 }));
    expect(store().answerDairy(ago(1), 'none')).toBe(true);
    expect(store().dairyBreak).toEqual({ startedOn: ago(3) });
  });
});

describe('restore', () => {
  it('새 값이 없는 옛 저장값은 null과 []이고 기존 기록은 그대로다', () => {
    const checkin = { id: 'c', checkedAt: '2026-11-01T00:00:00.000Z', status: 'CLEAR' as const };
    expect(restore({ profile: DEFAULT_PROFILE, checkins: [checkin] })).toMatchObject({ dairyBreak: null, dairyDays: [], checkins: [checkin] });
  });

  it('잘못된 날짜나 모르는 답은 그 항목만 빠진다', () => {
    const days = [{ day: '2027-01-02', answer: 'none' }, { day: '2026-13-40', answer: 'none' }, { day: '2027-01-03', answer: 'maybe' }, { day: '2027-02-30', answer: 'ate' }, 'x', { day: '2027-01-04', answer: 'little' }];
    expect(restore({ dairyDays: days }).dairyDays).toEqual([{ day: '2027-01-02', answer: 'none' }, { day: '2027-01-04', answer: 'little' }]);
  });

  it('시작일이 날짜가 아니면 null', () => {
    for (const startedOn of ['x', '2026-13-40', 20270101, null]) expect(restore({ dairyBreak: { startedOn } }).dairyBreak).toBeNull();
    expect(restore({ dairyBreak: 'x' }).dairyBreak).toBeNull();
    expect(restore({ dairyBreak: { startedOn: '2027-01-01' } }).dairyBreak).toEqual({ startedOn: '2027-01-01' });
  });

  it('같은 날이 둘이면 나중 것 하나만 남긴다', () => {
    expect(restore({ dairyDays: [{ day: '2027-01-02', answer: 'none' }, { day: '2027-01-02', answer: 'ate' }] }).dairyDays).toEqual([{ day: '2027-01-02', answer: 'ate' }]);
  });
});

describe('백업', () => {
  it('내보낸 파일을 가져오면 같다', () => {
    const data = state({ dairyBreak: { startedOn: '2027-01-01' }, dairyDays: [{ day: '2027-01-02', answer: 'little' }] });
    expect(parseBackup(buildBackup(data))).toEqual(data);
  });

  it('새 값이 없는 옛 파일도 읽는다', () => {
    const old = JSON.stringify({ app: 'skinpass', version: 1, exportedAt: '2026-12-01T00:00:00.000Z', data: { profile: DEFAULT_PROFILE, logs: [], checkins: [], recentProductIds: [] } });
    expect(parseBackup(old)).toEqual(state());
  });

  it('합칠 때 같은 날은 지금 기기의 답이 남고, 진행 중인 쉬기를 지킨다', () => {
    const mine = state({ dairyBreak: { startedOn: '2027-01-10' }, dairyDays: [{ day: '2027-01-12', answer: 'none' }] });
    const file = state({ dairyBreak: { startedOn: '2026-11-01' }, dairyDays: [{ day: '2027-01-11', answer: 'ate' }, { day: '2027-01-12', answer: 'ate' }] });
    expect(mergeBackup(mine, file)).toMatchObject({
      dairyBreak: { startedOn: '2027-01-10' },
      dairyDays: [{ day: '2027-01-11', answer: 'ate' }, { day: '2027-01-12', answer: 'none' }],
    });
  });

  it('지금 쉬기가 없으면 파일의 쉬기를 받는다', () => {
    expect(mergeBackup(state(), state({ dairyBreak: { startedOn: '2027-01-10' } })).dairyBreak).toEqual({ startedOn: '2027-01-10' });
  });
});
