/**
 * 기록 내보내기와 가져오기. 파일 형식이 바뀌면 FORMAT을 올리고 이전 형식을 읽는 코드를 남긴다.
 */

import { dayKey } from './format.ts';
import { tidyAvoids } from '../../shared/engine/avoids.ts';
import { restore, tidyDairyDays, type Saved } from '../store/useSkinPassStore.ts';

const FORMAT = 1;
export const MAX_BACKUP_BYTES = 5_000_000;

// 유제품 쉬기(dairyBreak, dairyDays)와 내가 피하는 것(avoids), 기록의 칼로리(kcal)와 모르는 기록 표시(unknown, QA-25)를 더할 때 FORMAT은 1 그대로 두었다.
// 이 값이 없는 옛 파일은 restore가 쉬기 전, 고르지 않음으로 읽는다. 사진 보내기 동의(photoConsent)는 기기 상태라 넣지 않는다.
export const buildBackup = ({ profile, logs, checkins, recentProductIds, dairyBreak, dairyDays, avoids }: Saved) =>
  JSON.stringify({ app: 'skinpass', version: FORMAT, exportedAt: new Date().toISOString(), data: { profile, logs, checkins, recentProductIds, dairyBreak, dairyDays, avoids } });

export function parseBackup(text: string): Saved | null {
  try {
    const file = JSON.parse(text) as { app?: unknown; version?: unknown; data?: unknown } | null;
    if (file?.app !== 'skinpass' || file.version !== FORMAT || typeof file.data !== 'object' || file.data === null) return null;
    return restore(file.data);
  } catch {
    return null;
  }
}

/**
 * 지금 기록을 지우지 않고 합친다. 유제품 차단은 어느 한쪽이라도 켜져 있으면 켠다.
 * 피부 타입과 하루 한도는 지금 기기에 식단 기록과 체크인이 하나도 없으면(새 기기) 파일의 것을, 있으면 지금 것을 쓴다(QA-08).
 * 유제품 쉬기는 지금 기기에서 진행 중이면 그것을 지키고, 없을 때만 파일의 것을 쓴다. 같은 날의 유제품 답은 지금 기기의 것이 남는다.
 * 내가 피하는 것은 두 쪽을 합친다(지금 기기의 것이 앞, 낱말은 상한까지).
 */
export function mergeBackup(current: Saved, incoming: Saved): Saved {
  // 앞에 있는 것(지금 기기의 기록)을 남기고 뒤의 중복은 버린다. 파일 안의 중복도 함께 걸러진다.
  const unique = <T,>(items: readonly T[], key: (item: T) => string) => [...new Map([...items].reverse().map((item) => [key(item), item])).values()].reverse();
  const fresh = current.logs.length === 0 && current.checkins.length === 0;
  return {
    profile: {
      ...current.profile,
      ...(fresh ? { skinType: incoming.profile.skinType, dailyLoadBudget: incoming.profile.dailyLoadBudget } : {}),
      strictDairyFree: current.profile.strictDairyFree || incoming.profile.strictDairyFree,
      strictCrossContamination: current.profile.strictCrossContamination || incoming.profile.strictCrossContamination,
    },
    logs: unique([...current.logs, ...incoming.logs], (l) => l.id).sort((a, b) => a.consumedAt.localeCompare(b.consumedAt)).slice(-2000),
    checkins: unique([...current.checkins, ...incoming.checkins], (c) => dayKey(c.checkedAt)).sort((a, b) => a.checkedAt.localeCompare(b.checkedAt)),
    recentProductIds: [...new Set([...current.recentProductIds, ...incoming.recentProductIds])].slice(0, 8),
    dairyBreak: current.dairyBreak ?? incoming.dairyBreak,
    // tidyDairyDays는 같은 날의 나중 것을 남기므로 지금 기기의 답을 뒤에 둔다.
    dairyDays: tidyDairyDays([...incoming.dairyDays, ...current.dairyDays]),
    avoids: tidyAvoids({ presets: [...current.avoids.presets, ...incoming.avoids.presets], words: [...current.avoids.words, ...incoming.avoids.words] }),
  };
}
