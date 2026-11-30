import { z } from 'zod';
import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { DEFAULT_PROFILE, skinProfileSchema, type AxisScores, type ConsumptionLog, type SkinCheckin, type SkinProfile, type SkinStatus } from '../../shared/types/domain.ts';
import { dayKey } from '../lib/format.ts';

export type TabKey = 'scan' | 'dining' | 'log' | 'profile';
export interface Toast { id: number; message: string; undo?: () => void; important?: boolean }

interface State {
  profile: SkinProfile;
  logs: ConsumptionLog[];
  checkins: SkinCheckin[];
  recentProductIds: string[];
  tab: TabKey;
  focusMenuId: string | null;
  toast: Toast | null;
  setTab(tab: TabKey, focusMenuId?: string | null): void;
  updateProfile(patch: Partial<SkinProfile>): void;
  addLog(entry: { name: string; axes: AxisScores; totalScore: number }): string;
  updateLog(id: string, patch: { axes: AxisScores; totalScore: number }): void;
  removeLog(id: string): void;
  checkIn(status: SkinStatus): void;
  addRecent(productId: string): void;
  showToast(message: string, undo?: () => void, important?: boolean): void;
  dismissToast(): void;
  importSaved(merge: (current: Saved) => Saved): void;
  resetAll(): void;
}

let counter = 0;
const newId = () => `${Date.now().toString(36)}-${(counter++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const score = (max: number) => z.number().min(0).max(max);
const iso = z.string().refine((s) => !Number.isNaN(Date.parse(s)));
const logSchema = z.object({
  id: z.string(), name: z.string(), consumedAt: iso, totalScore: score(100),
  axes: z.object({ dairy: score(35), sugar: score(35), carb: score(20), fat: score(20) }),
});
const checkinSchema = z.object({ id: z.string(), checkedAt: iso, status: z.enum(['CLEAR', 'OILY_CONGESTED', 'INFLAMED_ACNE', 'REDNESS']) });

const list = <T>(schema: z.ZodType<T>, value: unknown): T[] =>
  Array.isArray(value) ? value.flatMap((item) => { const r = schema.safeParse(item); return r.success ? [r.data] : []; }) : [];

/** 저장된 값이 일부 손상되어도 나머지 기록은 살린다. */
export function restore(saved: unknown): Pick<State, 'profile' | 'logs' | 'checkins' | 'recentProductIds'> {
  const data = (typeof saved === 'object' && saved !== null ? saved : {}) as Record<string, unknown>;
  const raw = (typeof data.profile === 'object' && data.profile !== null ? data.profile : {}) as Record<string, unknown>;
  const { skinType, strictDairyFree, strictCrossContamination, dailyLoadBudget } = skinProfileSchema.shape;
  const keep = <T>(schema: z.ZodType<T>, value: unknown, fallback: T): T => {
    const parsed = schema.safeParse(value);
    return parsed.success ? parsed.data : fallback;
  };
  return {
    profile: {
      skinType: keep(skinType, raw.skinType, DEFAULT_PROFILE.skinType),
      strictDairyFree: keep(strictDairyFree, raw.strictDairyFree, DEFAULT_PROFILE.strictDairyFree),
      strictCrossContamination: keep(strictCrossContamination, raw.strictCrossContamination, DEFAULT_PROFILE.strictCrossContamination),
      dailyLoadBudget: keep<number>(dailyLoadBudget, raw.dailyLoadBudget, DEFAULT_PROFILE.dailyLoadBudget),
    },
    logs: list(logSchema, data.logs),
    checkins: list(checkinSchema, data.checkins),
    recentProductIds: list(z.string(), data.recentProductIds),
  };
}

const EMPTY = { profile: DEFAULT_PROFILE, logs: [], checkins: [], recentProductIds: [] };

const KEY = 'skinpass';
let lastRaw: string | null = null;
let lastOwn: string | null = null;
let writeFailed = false;

const storage: StateStorage = {
  getItem: (name) => {
    try {
      return (lastRaw = lastOwn = localStorage.getItem(name));
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    // 알림이나 탭 이동처럼 저장할 내용이 그대로면 쓰지 않는다. 다른 탭의 최신 값을 덮어쓸 수 있다.
    if (value === lastOwn) return;
    lastOwn = value;
    try {
      localStorage.setItem(name, value);
      lastRaw = value;
      writeFailed = false;
    } catch {
      lastOwn = null;
      if (writeFailed) return;
      writeFailed = true;
      queueMicrotask(() => useSkinPassStore.getState().showToast('기기에 저장하지 못했습니다. 저장 공간을 확인해 주세요.'));
    }
  },
  removeItem: (name) => localStorage.removeItem(name),
};

/** 다른 탭이 먼저 저장한 값을 받아들인다. 오래된 탭이 유제품 차단 설정과 기록을 덮어쓰지 않게 한다. */
function pullOtherTab(): void {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null || raw === lastRaw) return;
    lastRaw = raw;
    useSkinPassStore.setState(restore((JSON.parse(raw) as { state?: unknown }).state));
  } catch {
    // 읽을 수 없는 값은 무시하고 현재 상태를 유지한다.
  }
}

export type Saved = Pick<State, 'profile' | 'logs' | 'checkins' | 'recentProductIds'>;

export const useSkinPassStore = create<State>()(
  persist(
    (set, get) => ({
      ...EMPTY,
      tab: 'scan',
      focusMenuId: null,
      toast: null,
      setTab: (tab, focusMenuId = null) => set({ tab, focusMenuId }),
      updateProfile: (patch) => { pullOtherTab(); set((s) => ({ profile: { ...s.profile, ...patch } })); },
      addLog: (entry) => {
        pullOtherTab();
        const log: ConsumptionLog = { ...entry, id: newId(), consumedAt: new Date().toISOString() };
        set((s) => ({ logs: [...s.logs, log].slice(-2000) }));
        get().showToast('오늘 식단에 기록했습니다', () => { pullOtherTab(); set((s) => ({ logs: s.logs.filter((l) => l.id !== log.id) })); });
        return log.id;
      },
      updateLog: (id, patch) => {
        pullOtherTab();
        set((s) => ({ logs: s.logs.map((l) => (l.id === id ? { ...l, ...patch } : l)) }));
      },
      removeLog: (id) => {
        pullOtherTab();
        const removed = get().logs.find((l) => l.id === id);
        if (!removed) return;
        set((s) => ({ logs: s.logs.filter((l) => l.id !== id) }));
        get().showToast('기록을 삭제했습니다', () => {
          pullOtherTab();
          set((s) => ({ logs: [...s.logs, removed].sort((a, b) => a.consumedAt.localeCompare(b.consumedAt)) }));
        });
      },
      checkIn: (status) => {
        pullOtherTab();
        const now = new Date();
        const entry: SkinCheckin = { id: newId(), checkedAt: now.toISOString(), status };
        set((s) => ({ checkins: [...s.checkins.filter((c) => dayKey(c.checkedAt) !== dayKey(now)), entry] }));
      },
      addRecent: (id) => { pullOtherTab(); set((s) => ({ recentProductIds: [id, ...s.recentProductIds.filter((r) => r !== id)].slice(0, 8) })); },
      showToast: (message, undo, important = false) => set({ toast: { id: counter++, message, important, ...(undo ? { undo } : {}) } }),
      dismissToast: () => set({ toast: null }),
      importSaved: (merge) => {
        pullOtherTab();
        set((s) => merge(s));
      },
      resetAll: () => { lastOwn = null; set({ ...EMPTY, toast: null }); },
    }),
    {
      name: KEY,
      version: 1,
      storage: createJSONStorage(() => storage),
      partialize: ({ profile, logs, checkins, recentProductIds }) => ({ profile, logs, checkins, recentProductIds }),
      merge: (saved, current) => ({ ...current, ...restore(saved) }),
    },
  ),
);

export const todayLoad = (logs: readonly ConsumptionLog[], now = new Date()) =>
  logs.filter((l) => dayKey(l.consumedAt) === dayKey(now)).reduce((sum, l) => sum + l.totalScore, 0);

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => { if (e.key === KEY) pullOtherTab(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pullOtherTab(); });
}
