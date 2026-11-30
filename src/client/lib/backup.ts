/**
 * 기록 내보내기와 가져오기. 파일 형식이 바뀌면 FORMAT을 올리고 이전 형식을 읽는 코드를 남긴다.
 */

import { dayKey } from './format.ts';
import { restore, type Saved } from '../store/useSkinPassStore.ts';

const FORMAT = 1;
export const MAX_BACKUP_BYTES = 5_000_000;

export const buildBackup = ({ profile, logs, checkins, recentProductIds }: Saved) =>
  JSON.stringify({ app: 'skinpass', version: FORMAT, exportedAt: new Date().toISOString(), data: { profile, logs, checkins, recentProductIds } });

export function parseBackup(text: string): Saved | null {
  try {
    const file = JSON.parse(text) as { app?: unknown; version?: unknown; data?: unknown } | null;
    if (file?.app !== 'skinpass' || file.version !== FORMAT || typeof file.data !== 'object' || file.data === null) return null;
    return restore(file.data);
  } catch {
    return null;
  }
}

/** 지금 기록을 지우지 않고 합친다. 유제품 차단은 어느 한쪽이라도 켜져 있으면 켠다. */
export function mergeBackup(current: Saved, incoming: Saved): Saved {
  const logIds = new Set(current.logs.map((l) => l.id));
  const days = new Set(current.checkins.map((c) => dayKey(c.checkedAt)));
  return {
    profile: {
      ...current.profile,
      strictDairyFree: current.profile.strictDairyFree || incoming.profile.strictDairyFree,
      strictCrossContamination: current.profile.strictCrossContamination || incoming.profile.strictCrossContamination,
    },
    logs: [...current.logs, ...incoming.logs.filter((l) => !logIds.has(l.id))].sort((a, b) => a.consumedAt.localeCompare(b.consumedAt)).slice(-2000),
    checkins: [...current.checkins, ...incoming.checkins.filter((c) => !days.has(dayKey(c.checkedAt)))].sort((a, b) => a.checkedAt.localeCompare(b.checkedAt)),
    recentProductIds: [...new Set([...current.recentProductIds, ...incoming.recentProductIds])].slice(0, 8),
  };
}
