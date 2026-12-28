// @vitest-environment jsdom
// 음식 사진에 필요한 저장값(2026-12-28 음식 사진): 여럿을 한 번에 기록, 칼로리 범위, 내가 피하는 것, 사진 보내기 동의, 스캔 갈래.
// 함께 볼 코드: src/client/store/useSkinPassStore.ts, src/client/lib/backup.ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildBackup, mergeBackup, parseBackup } from '../src/client/lib/backup.ts';
import * as usage from '../src/client/lib/usage.ts';
import { restore, todayKcal, useSkinPassStore, type Saved } from '../src/client/store/useSkinPassStore.ts';
import { NO_AVOIDS } from '../src/shared/engine/avoids.ts';
import { DEFAULT_PROFILE, type ConsumptionLog } from '../src/shared/types/domain.ts';

vi.mock('../src/client/lib/usage.ts', async (original) => ({ ...(await original<typeof usage>()), track: vi.fn() }));
const track = vi.mocked(usage.track);
const store = () => useSkinPassStore.getState();
const NOW = new Date(2027, 0, 20, 12);
const saved = () => JSON.parse(localStorage.getItem('skinpass')!).state;
const AXES = { dairy: 10, sugar: 5, carb: 0, fat: 0 };
const log = (id: string, extra: Partial<ConsumptionLog> = {}): ConsumptionLog => ({ id, name: id, consumedAt: NOW.toISOString(), axes: AXES, totalScore: 15, ...extra });
const state = (patch: Partial<Saved> = {}): Saved => ({ profile: DEFAULT_PROFILE, logs: [], checkins: [], recentProductIds: [], dairyBreak: null, dairyDays: [], avoids: NO_AVOIDS, ...patch });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  localStorage.clear();
  store().resetAll();
  track.mockClear();
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('addLogs', () => {
  it('여럿을 같은 시각으로 남기고 log_saved는 한 번, 되돌리면 그때 남긴 것만 모두 지운다', () => {
    useSkinPassStore.setState({ logs: [log('before', { consumedAt: new Date(2027, 0, 20, 8).toISOString() })] });
    store().addLogs([
      { name: '크림 파스타', axes: AXES, totalScore: 15, kcal: { min: 600, max: 800 } },
      { name: '샐러드', axes: { dairy: 0, sugar: 0, carb: 0, fat: 0 }, totalScore: 0, portion: 0.5, kcal: { min: 50, max: 80 } },
    ]);
    const logs = store().logs;
    expect(logs.map((l) => l.name)).toEqual(['before', '크림 파스타', '샐러드']);
    expect(logs[1]!.consumedAt).toBe(logs[2]!.consumedAt);
    expect(logs[1]!.kcal).toEqual({ min: 600, max: 800 });
    expect(logs[2]!.portion).toBe(0.5);
    expect(new Set(logs.map((l) => l.id)).size).toBe(3);
    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith('log_saved');
    expect(store().toast?.message).toBe('음식 2개를 기록했습니다');
    expect(saved().logs).toHaveLength(3);
    store().toast!.undo!();
    expect(store().logs.map((l) => l.name)).toEqual(['before']);
  });

  it('하나면 "오늘 식단에 기록했습니다", 빈 배열이면 아무것도 하지 않는다', () => {
    store().addLogs([]);
    expect(store().logs).toEqual([]);
    expect(store().toast).toBeNull();
    expect(track).not.toHaveBeenCalled();
    store().addLogs([{ name: '김밥', axes: AXES, totalScore: 15 }]);
    expect(store().toast?.message).toBe('오늘 식단에 기록했습니다');
    expect(store().logs[0]).not.toHaveProperty('kcal');
  });

  it('다른 탭이 남긴 기록을 덮어쓰지 않는다', () => {
    store().addLogs([{ name: '김밥', axes: AXES, totalScore: 15 }]);
    localStorage.setItem('skinpass', JSON.stringify({ state: { ...saved(), logs: [...saved().logs, log('other-tab')] }, version: 1 }));
    store().addLogs([{ name: '라면', axes: AXES, totalScore: 15 }]);
    expect(store().logs.map((l) => l.name)).toEqual(['김밥', 'other-tab', '라면']);
  });
});

describe('칼로리(kcal)', () => {
  it('잘못된 kcal은 그 값만 버리고 기록은 살린다', () => {
    const r = restore({ logs: [
      log('a', { kcal: { min: 'x' } as never }),
      log('b', { kcal: { min: 500, max: 300 } }),
      log('c', { kcal: { min: -1, max: 3 } }),
      log('d', { kcal: { min: 100, max: 200 } }),
      log('e'),
    ] });
    expect(r.logs.map((l) => l.id)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(r.logs.map((l) => 'kcal' in l)).toEqual([false, false, false, true, false]);
    expect(r.logs[3]!.kcal).toEqual({ min: 100, max: 200 });
  });

  it('todayKcal: 오늘 kcal이 있는 기록의 합과 개수', () => {
    const yesterday = new Date(2027, 0, 19, 12).toISOString();
    const logs = [log('a', { kcal: { min: 100, max: 200 } }), log('b'), log('c', { kcal: { min: 50, max: 80 } }), log('d', { consumedAt: yesterday, kcal: { min: 900, max: 900 } })];
    expect(todayKcal(logs, NOW)).toEqual({ total: { min: 150, max: 280 }, count: 2 });
    expect(todayKcal([log('b')], NOW)).toEqual({ total: null, count: 0 });
  });
});

describe('내가 피하는 것(avoids)', () => {
  it('옛 저장값과 옛 백업에는 없으므로 고르지 않은 것으로 읽는다', () => {
    expect(restore({ profile: DEFAULT_PROFILE, logs: [] }).avoids).toEqual(NO_AVOIDS);
    const old = JSON.stringify({ app: 'skinpass', version: 1, exportedAt: NOW.toISOString(), data: { profile: DEFAULT_PROFILE, logs: [log('a')], checkins: [], recentProductIds: [] } });
    const parsed = parseBackup(old)!;
    expect(parsed.avoids).toEqual(NO_AVOIDS);
    expect(parsed.logs).toHaveLength(1);
  });

  it('손상된 값에서 모르는 id, 중복, 빈 낱말, 너무 긴 낱말, 11번째 낱말을 버린다', () => {
    const words = ['고수', ' 고수 ', '', '   ', '아주아주아주긴낱말입니다', ...Array.from({ length: 10 }, (_, i) => `낱말${i}`), 3];
    const r = restore({ avoids: { presets: ['nuts', 'unknown', 'nuts', 'egg', 7], words } });
    expect(r.avoids.presets).toEqual(['nuts', 'egg']);
    expect(r.avoids.words).toEqual(['고수', ...Array.from({ length: 9 }, (_, i) => `낱말${i}`)]);
    expect(restore({ avoids: 'nuts' }).avoids).toEqual(NO_AVOIDS);
  });

  it('setAvoids는 같은 규칙으로 다듬어 저장한다', () => {
    store().setAvoids({ presets: ['egg', 'egg', 'choco'], words: [' 고수 ', '', '고수', 'Coriander', 'coriander'] });
    expect(store().avoids).toEqual({ presets: ['egg', 'choco'], words: ['고수', 'Coriander'] });
    expect(saved().avoids).toEqual(store().avoids);
  });

  it('다른 탭이 바꾼 avoids를 덮어쓰지 않는다', () => {
    store().setAvoids({ presets: ['egg'], words: [] });
    localStorage.setItem('skinpass', JSON.stringify({ state: { ...saved(), avoids: { presets: ['egg', 'nuts'], words: ['고수'] } }, version: 1 }));
    store().addLogs([{ name: '김밥', axes: AXES, totalScore: 15 }]);
    expect(store().avoids).toEqual({ presets: ['egg', 'nuts'], words: ['고수'] });
    expect(saved().avoids).toEqual({ presets: ['egg', 'nuts'], words: ['고수'] });
  });

  it('합치면 두 쪽을 합친다(지금 기기의 것이 앞, 상한까지)', () => {
    const current = state({ avoids: { presets: ['egg'], words: ['고수', ...Array.from({ length: 8 }, (_, i) => `a${i}`)] } });
    const incoming = state({ avoids: { presets: ['nuts', 'egg'], words: ['오이', '고수', '셀러리'] } });
    expect(mergeBackup(current, incoming).avoids).toEqual({ presets: ['egg', 'nuts'], words: ['고수', ...Array.from({ length: 8 }, (_, i) => `a${i}`), '오이'] });
  });
});

describe('사진 보내기 동의(photoConsent)', () => {
  it('동의하면 업체와 시각을 기기에 남기지만 내보내기 파일에는 넣지 않는다. avoids는 넣는다', () => {
    store().setPhotoConsent('테스트 업체');
    expect(store().photoConsent).toEqual({ vendor: '테스트 업체', at: NOW.toISOString() });
    expect(saved().photoConsent).toEqual({ vendor: '테스트 업체', at: NOW.toISOString() });
    store().setAvoids({ presets: ['nuts'], words: [] });
    const file = JSON.parse(buildBackup(store()));
    expect(file.data.avoids).toEqual({ presets: ['nuts'], words: [] });
    expect(file.data).not.toHaveProperty('photoConsent');
    expect(file.version).toBe(1);
  });

  it('잘못 저장된 동의는 없는 것으로 읽는다', async () => {
    for (const bad of [{ vendor: '', at: NOW.toISOString() }, { vendor: 'x', at: 'nope' }, 'yes', { vendor: 3 }]) {
      localStorage.setItem('skinpass', JSON.stringify({ state: { profile: DEFAULT_PROFILE, photoConsent: bad }, version: 1 }));
      await useSkinPassStore.persist.rehydrate();
      expect(store().photoConsent).toBeNull();
    }
    localStorage.setItem('skinpass', JSON.stringify({ state: { profile: DEFAULT_PROFILE, photoConsent: { vendor: '업체', at: NOW.toISOString() } }, version: 1 }));
    await useSkinPassStore.persist.rehydrate();
    expect(store().photoConsent).toEqual({ vendor: '업체', at: NOW.toISOString() });
  });

  it('다른 탭에서 한 동의를 받아들인다', () => {
    localStorage.setItem('skinpass', JSON.stringify({ state: { profile: DEFAULT_PROFILE, photoConsent: { vendor: '업체', at: NOW.toISOString() } }, version: 1 }));
    store().setAvoids({ presets: [], words: [] });
    expect(store().photoConsent).toEqual({ vendor: '업체', at: NOW.toISOString() });
  });
});

describe('스캔 갈래(scanMode)', () => {
  it('openScan은 스캔 탭과 갈래를 정하고, setTab은 갈래를 비운다. 저장하지 않는다', () => {
    store().openScan('barcode');
    expect(store().tab).toBe('scan');
    expect(store().scanMode).toBe('barcode');
    expect(saved()).not.toHaveProperty('scanMode');
    store().setTab('scan');
    expect(store().scanMode).toBeNull();
    store().openScan('photo');
    expect(store().scanMode).toBe('photo');
    store().setTab('home');
    expect(store().scanMode).toBeNull();
  });
});

describe('resetAll', () => {
  it('avoids, photoConsent, scanMode를 모두 비운다', () => {
    store().setAvoids({ presets: ['egg'], words: ['고수'] });
    store().setPhotoConsent('업체');
    store().openScan('photo');
    store().resetAll();
    expect(store().avoids).toEqual(NO_AVOIDS);
    expect(store().photoConsent).toBeNull();
    expect(store().scanMode).toBeNull();
  });
});
