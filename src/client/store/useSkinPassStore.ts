/**
 * 앱의 상태와 기기 저장(localStorage). 로그인이 없으므로 사용자의 기록은 여기에만 있다.
 *
 * 저장하는 값은 partialize에 적힌 16개뿐이다. 탭, 스캔 갈래(scanMode), 리포트 바로 열기(reportOpen), 알림은 저장하지 않는다.
 * onboarded(시작 안내를 마쳤는지), requests·requestsCheckedOn(등록 요청한 바코드, lib/requestWatch.ts), reminderHour(아침 알림 시각, lib/push.ts), cameraStarted(카메라를 켠 적이 있는지), onboardedOn(시작 안내를 마친 날),
 * labelChecks(등록되지 않은 바코드에 사용자가 포장지에서 본 우유 표시), installHintDismissed(홈의 설치 권유를 닫았는지),
 * photoConsent(음식 사진을 어느 업체로 보내는 데 동의했는지)는 기록이 아니라 기기의 상태라서 내보내기 파일(Saved)에는 넣지 않는다.
 * dairyBreak(유제품 쉬기 8주를 시작한 날), dairyDays(날마다 유제품을 먹었는지의 답), avoids(내가 피하는 것)는 기록이라 Saved에 든다
 * (engine/dairyBreak.ts, engine/avoids.ts).
 *
 * 저장할 값을 추가하려면
 *   1. State와 EMPTY에 더한다
 *   2. restore에서 검증하며 되살린다
 *   3. partialize와 Saved에 더한다
 *   4. lib/backup.ts의 내보내기와 합치기에 더한다
 *
 * 여러 탭에 대한 규칙
 * - 저장할 값을 바꾸는 동작은 맨 앞에서 pullOtherTab()을 부른다(모두 지우는 resetAll은 예외). 빠뜨리면 오래된 탭이 유제품 차단을 끌 수 있다.
 */

import { z } from 'zod';
import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import { DEFAULT_PROFILE, skinProfileSchema, type AxisScores, type ConsumptionLog, type SkinCheckin, type SkinProfile, type SkinStatus } from '../../shared/types/domain.ts';
import { PROGRAM_DAYS, dayNumber, type DairyAnswer, type DairyBreak, type DairyDay } from '../../shared/engine/dairyBreak.ts';
import { NO_AVOIDS, tidyAvoids, type Avoids } from '../../shared/engine/avoids.ts';
import { sumRanges } from '../../shared/photo/mealAnalysis.ts';
import type { Range } from '../../shared/photo/reading.ts';
import { dayKey } from '../lib/format.ts';
import { MAX_PORTION, PORTIONS, scalePortion } from '../lib/portion.ts';
import { OPEN_KEY, track } from '../lib/usage.ts';

/** 등록 요청. checkedAt은 마지막으로 등록 여부를 물은 시각이며, 오래 묻지 않은 것부터 묻는다(독립 리뷰 21-5). */
export interface ProductRequest { code: string; at: string; checkedAt?: string }
const MAX_REQUESTS = 20;

/**
 * 등록되지 않은 바코드에 대해 사용자가 포장지의 알레르기 표시에서 직접 본 우유 표시(components/scanner/UnknownProductSheet.tsx).
 * 앱이 검수한 정보가 아니다. 그 바코드의 미등록 안내에 사용자 자신의 메모로만 보여 주고, 점수·판정·대체품 추천에는 쓰지 않는다.
 * 서버로 보내지 않는다(docs/decisions/0003). "모르겠음"은 저장하지 않고 지운다.
 */
export interface LabelCheck { code: string; milk: 'yes' | 'no'; at: string }
const MAX_LABEL_CHECKS = 100;
// 유제품 답은 최근 이만큼만 남긴다. 8주(56일)를 몇 번 되풀이해도 남을 만큼이다.
const MAX_DAIRY_DAYS = 400;

// home은 시안(skinpass.html)의 대시보드. 앱을 열면 홈이 먼저 보이고, 스캔은 아래 탭 가운데 버튼으로 연다.
export type TabKey = 'home' | 'scan' | 'dining' | 'log' | 'profile';
export interface Toast { id: number; message: string; undo?: () => void }
/** 음식 사진을 보내는 데 동의한 업체와 시각. 업체가 바뀌면 다시 묻는다(설계 docs/superpowers/specs/2026-12-28-food-photo-design.md). */
export interface PhotoConsent { vendor: string; at: string }
export type ScanMode = 'photo' | 'barcode';

interface State {
  profile: SkinProfile;
  logs: ConsumptionLog[];
  checkins: SkinCheckin[];
  recentProductIds: string[];
  /** 유제품 쉬기 8주. 시작하지 않았거나 그만두면 null */
  dairyBreak: DairyBreak | null;
  /** 날마다 유제품을 먹었는지의 답. day는 먹은 날이다. 날짜순, 하루에 하나 */
  dairyDays: DairyDay[];
  /** 오늘부터 유제품 쉬기를 시작한다. 지난 답은 지우지 않는다. */
  startBreak(): void;
  /** 쉬기를 그만둔다. 답과 체크인은 지우지 않는다. */
  stopBreak(): void;
  /**
   * day(먹은 날)의 유제품 답을 남긴다. 쉬는 중이고, 오늘이 아닌 최근 7일이며, 쉬기의 1~56일째일 때만 받는다. 받았으면 true.
   * 오늘은 아직 하루가 끝나지 않아 묻지 않는다(홈은 어제를 묻는다).
   */
  answerDairy(day: string, answer: DairyAnswer): boolean;
  /** 내가 피하는 것(engine/avoids.ts). 기록과 함께 내보낸다. */
  avoids: Avoids;
  /** 다듬어서(tidyAvoids) 저장한다. */
  setAvoids(next: Avoids): void;
  /** 음식 사진을 보내는 데 동의했는지. 기기 상태라 내보내지 않는다. */
  photoConsent: PhotoConsent | null;
  setPhotoConsent(vendor: string): void;
  /** 스캔 탭의 갈래. 저장하지 않는다. null이면 화면이 정한다(모델이 있으면 사진, 없으면 바코드). */
  scanMode: ScanMode | null;
  /** 홈에서 트리거 리포트를 바로 연 상태. preview면 예시 기록으로 보인다. 저장하지 않으며 탭을 옮기면 null이 된다. */
  reportOpen: 'mine' | 'preview' | null;
  /** 피부 로그를 열고 트리거 리포트로 내려간다. */
  openReport(which: 'mine' | 'preview'): void;
  /** 스캔 탭을 열고 갈래를 정한다. setTab('scan')은 갈래를 null로 둔다. */
  openScan(mode: ScanMode): void;
  /** 처음 여는 사람에게 묻는 시작 안내를 마쳤는지(components/onboarding/WelcomeSheet.tsx) */
  onboarded: boolean;
  /** 이 기기에서 카메라를 켠 적이 있는지. 새 기기는 false라 첫 화면에서 카메라를 자동으로 켜지 않는다. */
  cameraStarted: boolean;
  startCamera(): void;
  /** 시작 안내를 마친 날(YYYY-MM-DD). 첫날에는 아침 체크인 안내를 숨기려고 남긴다. */
  onboardedOn: string | null;
  /** 등록 요청한 바코드와 요청한 시각. 등록되면 알리려고 남긴다(lib/requestWatch.ts). */
  requests: ProductRequest[];
  /** 등록 여부를 마지막으로 확인한 날(YYYY-MM-DD). 하루 한 번만 묻는다. */
  requestsCheckedOn: string | null;
  /** 아침 체크인 알림을 받는 시각(한국 시각). 끄면 null */
  reminderHour: number | null;
  /** 사용자가 포장지에서 확인한 우유 표시(바코드별). 앱이 검수한 정보가 아니다. */
  labelChecks: LabelCheck[];
  /** 바코드의 우유 표시 메모를 남긴다. null이면 지운다(모르겠음). */
  setLabelCheck(code: string, milk: LabelCheck['milk'] | null): void;
  /** 홈의 설치 권유(기록이 2번 쌓인 뒤 한 번)를 닫았는지. 프로필의 설치 안내와는 상관없다. */
  installHintDismissed: boolean;
  dismissInstallHint(): void;
  tab: TabKey;
  focusMenuId: string | null;
  toast: Toast | null;
  /** 스캔 화면의 아침 체크인 안내를 닫았는지. 저장하지 않아 앱을 다시 열면 다시 보인다. */
  checkinReminderHidden: boolean;
  hideCheckinReminder(): void;
  /** 차단처럼 놓치면 안 되는 알림. 일반 알림에 밀려나지 않으며 직접 닫을 때까지 남는다. */
  notice: string | null;
  setTab(tab: TabKey, focusMenuId?: string | null): void;
  updateProfile(patch: Partial<SkinProfile>): void;
  /** 시작 안내에서 고른 설정을 저장하고 다시 묻지 않는다. 고르지 않은 값은 그대로 둔다. */
  finishOnboarding(patch: Partial<SkinProfile>): void;
  addRequest(code: string): void;
  setReminderHour(hour: number | null): void;
  /** 확인한 날을 남기고, 등록되었거나 오래된 요청(done)을 뺀다. asked에 적힌 요청은 물은 시각(at)을 남긴다. */
  markRequestsChecked(day: string, done: readonly string[], asked?: readonly string[], at?: string): void;
  /** unknown: 직접 기록의 "잘 모르겠음"(QA-25). 점수는 0으로 넘기고, 분석에서 빠진다. */
  addLog(entry: { name: string; axes: AxisScores; totalScore: number; portion?: number; unknown?: true }): string;
  /**
   * 여럿을 한 번에 같은 시각으로 남긴다(음식 사진의 "먹었어요"). log_saved는 한 번만 세고, 되돌리면 그때 남긴 것을 모두 지운다.
   * axes, totalScore, kcal은 이미 양을 곱한 값이다. 빈 배열이면 아무것도 하지 않는다.
   */
  addLogs(entries: readonly { name: string; axes: AxisScores; totalScore: number; portion?: number; kcal?: Range }[]): void;
  /** 최신 정보로 다시 계산한 1개 기준 점수를 넣는다. 기록의 양만큼 곱해서 저장한다. */
  updateLog(id: string, patch: { axes: AxisScores; totalScore: number }): void;
  removeLog(id: string): void;
  /** 먹은 시각을 바꾼다. 최근 7일 안의 지난 시각만 받는다. 받았으면 true. */
  setLogTime(id: string, iso: string): boolean;
  /** day(YYYY-MM-DD)를 주면 그날 아침 9시로 지난 체크인을 남긴다. 오늘을 포함한 최근 7일만 받는다. */
  checkIn(status: SkinStatus, day?: string): void;
  addRecent(productId: string): void;
  showToast(message: string, undo?: () => void, important?: boolean): void;
  dismissToast(): void;
  dismissNotice(): void;
  importSaved(merge: (current: Saved) => Saved): void;
  resetAll(): void;
}

// 기록 ID. 보안 연결이 아닌 주소에서도 동작하도록 crypto.randomUUID를 쓰지 않는다.
let counter = 0;
const newId = () => `${Date.now().toString(36)}-${(counter++).toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

// ── 저장된 값 검증 ──
// 축의 상한은 skinLoadEngine.ts의 AXIS_LIMITS에 먹은 양의 최대(MAX_PORTION배)를 곱한 값이다.
const score = (max: number) => z.number().min(0).max(max * MAX_PORTION);
const iso = z.string().refine((s) => !Number.isNaN(Date.parse(s)));
// 칼로리 범위의 상한은 사진 응답의 상한(5000kcal, shared/photo/reading.ts)에 먹은 양의 최대를 곱한 값이다.
const kcalSchema = z.object({ min: z.number().finite().min(0), max: z.number().finite().max(5000 * MAX_PORTION) }).refine((r) => r.min <= r.max);
// kcal이 잘못되었으면 그 값만 버리고 기록은 살린다. 식단 기록을 칼로리 때문에 잃지 않는다.
// unknown("잘 모르겠음"으로 남긴 직접 기록, QA-25)도 같다. true가 아니면 그 값만 버린다. 적지 않으면 zod가 모르는 값으로 보고 지워 버린다.
const logSchema = z.object({
  id: z.string(), name: z.string(), consumedAt: iso, totalScore: score(100),
  axes: z.object({ dairy: score(35), sugar: score(35), carb: score(20), fat: score(20) }),
  portion: z.number().refine((p) => PORTIONS.some(([v]) => v === p)).optional(),
  kcal: z.unknown().optional(),
  unknown: z.unknown().optional(),
}).transform(({ kcal, unknown, ...rest }): ConsumptionLog => {
  const parsed = kcalSchema.safeParse(kcal);
  return { ...rest, ...(parsed.success ? { kcal: parsed.data } : {}), ...(unknown === true ? { unknown: true as const } : {}) };
});
const checkinSchema = z.object({ id: z.string(), checkedAt: iso, status: z.enum(['CLEAR', 'OILY_CONGESTED', 'INFLAMED_ACNE', 'REDNESS']) });
// 달력에 있는 날짜(YYYY-MM-DD)만 받는다. 2026-13-40이나 2027-02-30은 버린다.
const day = z.string().refine((s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y!, m! - 1, d!));
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === s;
});
const dairyBreakSchema = z.object({ startedOn: day });
const dairyDaySchema = z.object({ day, answer: z.enum(['none', 'little', 'ate']) });

/** 같은 날은 나중 것 하나만 남기고 날짜순으로, 최근 MAX_DAIRY_DAYS개까지 */
export const tidyDairyDays = (days: readonly DairyDay[]): DairyDay[] =>
  [...new Map(days.map((d) => [d.day, d])).values()].sort((a, b) => a.day.localeCompare(b.day)).slice(-MAX_DAIRY_DAYS);

// 배열에서 검증을 통과한 항목만 남긴다.
const list = <T>(schema: z.ZodType<T>, value: unknown): T[] =>
  Array.isArray(value) ? value.flatMap((item) => { const r = schema.safeParse(item); return r.success ? [r.data] : []; }) : [];

/** 저장된 값이 일부 손상되어도 나머지 기록은 살린다. */
export function restore(saved: unknown): Saved {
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
    // 이 값이 생기기 전의 저장값과 백업 파일에는 없다. 쉬기 전으로 본다.
    dairyBreak: keep(dairyBreakSchema.nullable(), data.dairyBreak ?? null, null),
    dairyDays: tidyDairyDays(list(dairyDaySchema, data.dairyDays)),
    // 이 값이 생기기 전의 저장값과 백업 파일에는 없다. 고르지 않은 것으로 본다.
    avoids: tidyAvoids(data.avoids),
  };
}

/**
 * 저장된 값에서 시작 안내를 마쳤는지 읽는다. 저장된 것이 없으면 새로 설치한 기기라 묻는다.
 * 이 값이 생기기 전의 버전을 쓰던 기기는 이미 설정을 골랐을 수 있으므로 다시 묻지 않는다.
 * 확인할 테스트: tests/onboarding.test.tsx의 "시작 안내 저장"
 */
export function readOnboarded(saved: unknown): boolean {
  if (typeof saved !== 'object' || saved === null) return false;
  const value = (saved as { onboarded?: unknown }).onboarded;
  return typeof value === 'boolean' ? value : true;
}

/**
 * 저장된 값에서 카메라를 켠 적이 있는지 읽는다. 저장된 것이 없으면 새 기기라 false.
 * 이 값이 생기기 전의 버전을 쓰던 기기는 카메라가 자동으로 켜지던 기기이므로 true로 이어 간다.
 * 확인할 테스트: tests/onboarding.test.tsx의 "시작 안내 저장"
 */
export function readCameraStarted(saved: unknown): boolean {
  if (typeof saved !== 'object' || saved === null) return false;
  const value = (saved as { cameraStarted?: unknown }).cameraStarted;
  return typeof value === 'boolean' ? value : true;
}

/** 저장된 값에서 시작 안내를 마친 날을 읽는다. YYYY-MM-DD 형식이 아니면 null. 확인할 테스트: tests/onboarding.test.tsx의 "시작 안내 저장" */
export function readOnboardedOn(saved: unknown): string | null {
  const value = typeof saved === 'object' && saved !== null ? (saved as { onboardedOn?: unknown }).onboardedOn : null;
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

/** 지난 기록을 고치거나 넣을 수 있는 기간(오늘 포함 일수). 72시간 분석에 쓰려고 넉넉히 잡았다. */
export const BACKFILL_DAYS = 7;

/** 오늘(0)부터 BACKFILL_DAYS-1일 전까지의 날짜 키. 체크인 날짜 고르기에 쓴다. */
export function backfillDays(now = new Date()): string[] {
  return Array.from({ length: BACKFILL_DAYS }, (_, i) => { const d = new Date(now); d.setDate(d.getDate() - i); return dayKey(d); });
}

const isoText = z.string().refine((s) => !Number.isNaN(Date.parse(s)));
const requestSchema = z.object({ code: z.string().regex(/^\d{8,14}$/), at: isoText, checkedAt: isoText.optional() });

/** 저장된 등록 요청을 읽는다. 이 값이 생기기 전의 저장값이나 잘못된 항목은 버린다. */
export function readRequests(saved: unknown): ProductRequest[] {
  const value = typeof saved === 'object' && saved !== null ? (saved as { requests?: unknown }).requests : undefined;
  return Array.isArray(value) ? value.flatMap((item) => { const r = requestSchema.safeParse(item); return r.success ? [r.data] : []; }).slice(-MAX_REQUESTS) : [];
}

const readCheckedOn = (saved: unknown): string | null => {
  const value = typeof saved === 'object' && saved !== null ? (saved as { requestsCheckedOn?: unknown }).requestsCheckedOn : null;
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
};

/** 저장된 알림 시각을 읽는다. 고를 수 있는 시각(5~11시)이 아니면 꺼진 것으로 본다. */
export function readReminderHour(saved: unknown): number | null {
  const value = typeof saved === 'object' && saved !== null ? (saved as { reminderHour?: unknown }).reminderHour : null;
  return typeof value === 'number' && Number.isInteger(value) && value >= 5 && value <= 11 ? value : null;
}

const labelCheckSchema = z.object({ code: z.string().regex(/^\d{8,14}$/), milk: z.enum(['yes', 'no']), at: isoText });

/** 저장된 우유 표시 메모를 읽는다. 이 값이 생기기 전의 저장값이나 잘못된 항목은 버린다. */
export function readLabelChecks(saved: unknown): LabelCheck[] {
  const value = typeof saved === 'object' && saved !== null ? (saved as { labelChecks?: unknown }).labelChecks : undefined;
  return Array.isArray(value) ? value.flatMap((item) => { const r = labelCheckSchema.safeParse(item); return r.success ? [r.data] : []; }).slice(-MAX_LABEL_CHECKS) : [];
}

/** 저장된 값에서 홈의 설치 권유를 닫았는지 읽는다. 이 값이 생기기 전의 기기도 아직 닫지 않은 것으로 본다(한 번 보여 준다). */
export function readInstallHintDismissed(saved: unknown): boolean {
  const value = typeof saved === 'object' && saved !== null ? (saved as { installHintDismissed?: unknown }).installHintDismissed : undefined;
  return value === true;
}

/** 저장된 사진 보내기 동의를 읽는다. 업체 이름이 비었거나 시각이 잘못되었으면 동의하지 않은 것으로 본다. */
export function readPhotoConsent(saved: unknown): PhotoConsent | null {
  const value = typeof saved === 'object' && saved !== null ? (saved as { photoConsent?: unknown }).photoConsent : null;
  const parsed = z.object({ vendor: z.string().min(1).max(100), at: isoText }).safeParse(value);
  return parsed.success ? parsed.data : null;
}

const EMPTY: Saved = { profile: DEFAULT_PROFILE, logs: [], checkins: [], recentProductIds: [], dairyBreak: null, dairyDays: [], avoids: NO_AVOIDS };

// ── 기기 저장 ──
// lastRaw: 마지막으로 읽거나 쓴 저장 값. 다르면 다른 탭이 바꾼 것이다.
// lastOwn: 이 탭이 마지막으로 쓴 값. 같으면 쓰지 않는다.
// writeFailed: 저장 실패 알림을 한 번만 띄우기 위한 표시
const KEY = 'skinpass';
let lastRaw: string | null = null;
let lastOwn: string | null = null;
let writeFailed = false;

/**
 * 저장된 값이 JSON으로 읽히는지 확인한다. 읽히지 않으면 keep에 원본을 넘기고 null(저장된 것 없음)을 돌려준다.
 * 그대로 두면 앱은 빈 상태로 시작하고 다음 저장 때 손상된 원본을 말없이 덮어쓴다(QA-07).
 */
export function guardSaved(raw: string | null, keep: (raw: string) => void): string | null {
  if (raw === null) return null;
  try {
    // JSON이어도 { state: {...} } 모양이 아니면 읽을 수 없는 값이다. 이것도 말없이 덮어쓰지 않는다.
    const state = (JSON.parse(raw) as { state?: unknown } | null)?.state;
    if (typeof state !== 'object' || state === null || Array.isArray(state)) throw new Error('unexpected shape');
    return raw;
  } catch {
    keep(raw);
    return null;
  }
}

// 손상된 원본을 옮겨 두는 곳. 복구를 시도할 수 있게 지우지 않는다.
const DAMAGED_KEY = 'skinpass-damaged';

const storage: StateStorage = {
  getItem: (name) => {
    try {
      const raw = guardSaved(localStorage.getItem(name), (damaged) => {
        try { localStorage.setItem(DAMAGED_KEY, damaged); } catch { /* 보관하지 못해도 앱은 계속 쓴다 */ }
        // 저장소가 만들어진 뒤에 알린다(이 함수는 저장소를 만드는 도중에 불린다).
        setTimeout(() => useSkinPassStore.getState().showToast('저장된 기록을 읽지 못해 처음 상태로 시작합니다.', undefined, true), 0);
      });
      return (lastRaw = lastOwn = raw);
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
    const state = (JSON.parse(raw) as { state?: unknown } | null)?.state;
    // 형식이 다른 값으로 기록과 차단 설정을 비우지 않는다.
    if (typeof state !== 'object' || state === null || Array.isArray(state)) return;
    lastRaw = raw;
    const next = restore(state);
    const { profile } = useSkinPassStore.getState();
    // 이 탭의 저장이 실패한 상태라면 다른 탭은 켜진 차단을 모른다. 켜진 차단은 그대로 둔다.
    if (writeFailed) {
      next.profile.strictDairyFree ||= profile.strictDairyFree;
      next.profile.strictCrossContamination ||= profile.strictCrossContamination;
    }
    // 다른 탭에서 시작 안내를 마쳤으면 이 탭에서도 다시 묻지 않는다.
    // 다른 탭이 남긴 등록 요청과 확인한 날도 받는다(같은 날 두 탭이 함께 묻지 않게).
    const shared = { requests: readRequests(state), requestsCheckedOn: readCheckedOn(state), reminderHour: readReminderHour(state), cameraStarted: readCameraStarted(state), onboardedOn: readOnboardedOn(state), labelChecks: readLabelChecks(state), installHintDismissed: readInstallHintDismissed(state), photoConsent: readPhotoConsent(state) };
    useSkinPassStore.setState(readOnboarded(state) ? { ...next, ...shared, onboarded: true } : { ...next, ...shared });
  } catch {
    // 읽을 수 없는 값은 무시하고 현재 상태를 유지한다.
  }
}

export type Saved = Pick<State, 'profile' | 'logs' | 'checkins' | 'recentProductIds' | 'dairyBreak' | 'dairyDays' | 'avoids'>;

export const useSkinPassStore = create<State>()(
  persist(
    (set, get) => ({
      ...EMPTY,
      onboarded: false,
      cameraStarted: false,
      onboardedOn: null,
      startCamera: () => { pullOtherTab(); set({ cameraStarted: true }); },
      requests: [],
      requestsCheckedOn: null,
      reminderHour: null,
      labelChecks: [],
      installHintDismissed: false,
      photoConsent: null,
      scanMode: null,
      reportOpen: null,
      tab: 'home',
      focusMenuId: null,
      toast: null,
      notice: null,
      checkinReminderHidden: false,
      hideCheckinReminder: () => set({ checkinReminderHidden: true }),
      setTab: (tab, focusMenuId = null) => set({ tab, focusMenuId, scanMode: null, reportOpen: null }),
      openScan: (mode) => set({ tab: 'scan', focusMenuId: null, scanMode: mode, reportOpen: null }),
      openReport: (which) => set({ tab: 'log', focusMenuId: null, scanMode: null, reportOpen: which }),
      // ── 동작 ── 저장할 값을 바꾸는 동작은 반드시 pullOtherTab()으로 시작한다.
      updateProfile: (patch) => { pullOtherTab(); set((s) => ({ profile: { ...s.profile, ...patch } })); },
      setReminderHour: (hour) => { pullOtherTab(); set({ reminderHour: hour }); },
      addRequest: (code) => {
        pullOtherTab();
        set((s) => ({ requests: [...s.requests.filter((r) => r.code !== code), { code, at: new Date().toISOString() }].slice(-MAX_REQUESTS) }));
      },
      setLabelCheck: (code, milk) => {
        pullOtherTab();
        set((s) => {
          const rest = s.labelChecks.filter((c) => c.code !== code);
          return { labelChecks: milk === null ? rest : [...rest, { code, milk, at: new Date().toISOString() }].slice(-MAX_LABEL_CHECKS) };
        });
      },
      dismissInstallHint: () => { pullOtherTab(); set({ installHintDismissed: true }); },
      setAvoids: (next) => { pullOtherTab(); set({ avoids: tidyAvoids(next) }); },
      setPhotoConsent: (vendor) => { pullOtherTab(); set({ photoConsent: { vendor, at: new Date().toISOString() } }); },
      markRequestsChecked: (day, done, asked = [], at = new Date().toISOString()) => {
        pullOtherTab();
        set((s) => ({ requestsCheckedOn: day, requests: s.requests.filter((r) => !done.includes(r.code)).map((r) => (asked.includes(r.code) ? { ...r, checkedAt: at } : r)) }));
      },
      finishOnboarding: (patch) => { pullOtherTab(); set((s) => ({ profile: { ...s.profile, ...patch }, onboarded: true, onboardedOn: dayKey(new Date()) })); },
      // 기록하고 되돌리기 알림을 띄운다. 최근 2000개만 남긴다. 반환값은 나중에 점수를 고칠 때 쓴다.
      addLog: (entry) => {
        pullOtherTab();
        const log: ConsumptionLog = { ...entry, id: newId(), consumedAt: new Date().toISOString() };
        set((s) => ({ logs: [...s.logs, log].slice(-2000) }));
        track('log_saved');
        // 같은 이름을 오늘 여러 번 기록하면 몇 번째인지 알린다. 한 번과 여러 번의 알림이 같아 헷갈렸다(tests/diningRepeatLog.test.tsx).
        const nth = todayCountOf(get().logs, log.name);
        get().showToast(nth > 1 ? `오늘 ${nth}번째로 기록했습니다` : '오늘 식단에 기록했습니다', () => { pullOtherTab(); set((s) => ({ logs: s.logs.filter((l) => l.id !== log.id) })); });
        return log.id;
      },
      addLogs: (entries) => {
        if (entries.length === 0) return;
        pullOtherTab();
        const at = new Date().toISOString();
        const added: ConsumptionLog[] = entries.map((e) => ({ ...e, id: newId(), consumedAt: at }));
        const ids = new Set(added.map((l) => l.id));
        set((s) => ({ logs: [...s.logs, ...added].slice(-2000) }));
        track('log_saved');
        get().showToast(added.length === 1 ? '오늘 식단에 기록했습니다' : `음식 ${added.length}개를 기록했습니다`, () => { pullOtherTab(); set((s) => ({ logs: s.logs.filter((l) => !ids.has(l.id)) })); });
      },
      // 최신 정보가 왔을 때 점수만 고친다. 이미 되돌린 기록은 되살리지 않는다.
      updateLog: (id, patch) => {
        pullOtherTab();
        set((s) => ({ logs: s.logs.map((l) => (l.id === id ? { ...l, ...scalePortion(patch, l.portion ?? 1) } : l)) }));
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
      setLogTime: (id, iso) => {
        const at = Date.parse(iso);
        const now = new Date();
        // 1분은 기기와 입력의 시각 차이를 봐준다. 7일 전 0시보다 이르면 받지 않는다.
        const oldest = new Date(now);
        oldest.setDate(now.getDate() - (BACKFILL_DAYS - 1));
        oldest.setHours(0, 0, 0, 0);
        if (Number.isNaN(at) || at > now.getTime() + 60_000 || at < oldest.getTime()) return false;
        pullOtherTab();
        if (!get().logs.some((l) => l.id === id)) return false;
        set((s) => ({ logs: s.logs.map((l) => (l.id === id ? { ...l, consumedAt: new Date(at).toISOString() } : l)) }));
        return true;
      },
      // 하루에 하나만 남긴다. 같은 날 다시 누르면 바뀐다.
      // 지난 날은 그날 아침 9시로 남긴다. 72시간 분석(correlationEngine.ts)이 체크인 시각을 기준으로 앞의 식단을 보기 때문이다.
      checkIn: (status, day) => {
        const now = new Date();
        const today = dayKey(now);
        if (day !== undefined && !backfillDays(now).includes(day)) return;
        pullOtherTab();
        const [y, m, d] = (day ?? today).split('-').map(Number);
        const at = day === undefined || day === today ? now : new Date(y!, m! - 1, d!, 9);
        const entry: SkinCheckin = { id: newId(), checkedAt: at.toISOString(), status };
        set((s) => ({ checkins: [...s.checkins.filter((c) => dayKey(c.checkedAt) !== dayKey(at)), entry].sort((a, b) => a.checkedAt.localeCompare(b.checkedAt)) }));
        track('checkin_saved');
      },
      startBreak: () => {
        pullOtherTab();
        set({ dairyBreak: { startedOn: dayKey(new Date()) } });
        track('break_started');
      },
      stopBreak: () => { pullOtherTab(); set({ dairyBreak: null }); },
      // 쉬기 상태는 다른 탭에서 바뀌었을 수 있어 먼저 받아 온 뒤 확인한다.
      answerDairy: (day, answer) => {
        pullOtherTab();
        const b = get().dairyBreak;
        const n = b ? dayNumber(b, day) : 0;
        if (!b || !backfillDays().slice(1).includes(day) || n < 1 || n > PROGRAM_DAYS) return false;
        set((s) => ({ dairyDays: tidyDairyDays([...s.dairyDays, { day, answer }]) }));
        track('dairy_saved');
        return true;
      },
      addRecent: (id) => { pullOtherTab(); set((s) => ({ recentProductIds: [id, ...s.recentProductIds.filter((r) => r !== id)].slice(0, 8) })); },
      showToast: (message, undo, important = false) => set(important ? { notice: message } : { toast: { id: counter++, message, ...(undo ? { undo } : {}) } }),
      dismissNotice: () => set({ notice: null }),
      dismissToast: () => set({ toast: null }),
      importSaved: (merge) => {
        pullOtherTab();
        set((s) => merge(s));
      },
      // lastOwn을 비워야 값이 같아도 반드시 저장된다.
      // 유제품 차단도 처음 값(꺼짐)으로 돌아가므로 시작 안내를 다시 보여 준다.
      // 따로 보관해 둔 손상된 값도 이 기기의 기록이므로 함께 지운다(개인정보 안내의 약속).
      resetAll: () => {
        lastOwn = null;
        try { localStorage.removeItem(DAMAGED_KEY); localStorage.removeItem(OPEN_KEY); } catch { /* 저장소를 쓸 수 없으면 지울 것도 없다 */ }
        set({ ...EMPTY, onboarded: false, cameraStarted: false, onboardedOn: null, requests: [], requestsCheckedOn: null, reminderHour: null, labelChecks: [], installHintDismissed: false, photoConsent: null, scanMode: null, reportOpen: null, checkinReminderHidden: false, toast: null, notice: null });
      },
    }),
    {
      name: KEY,
      version: 1,
      storage: createJSONStorage(() => storage),
      // 기기에 저장하는 값. 여기에 없으면 새로고침할 때 사라진다.
      partialize: ({ profile, logs, checkins, recentProductIds, dairyBreak, dairyDays, avoids, onboarded, cameraStarted, onboardedOn, requests, requestsCheckedOn, reminderHour, labelChecks, installHintDismissed, photoConsent }) => ({ profile, logs, checkins, recentProductIds, dairyBreak, dairyDays, avoids, onboarded, cameraStarted, onboardedOn, requests, requestsCheckedOn, reminderHour, labelChecks, installHintDismissed, photoConsent }),
      merge: (saved, current) => ({ ...current, ...restore(saved), onboarded: readOnboarded(saved), cameraStarted: readCameraStarted(saved), onboardedOn: readOnboardedOn(saved), requests: readRequests(saved), requestsCheckedOn: readCheckedOn(saved), reminderHour: readReminderHour(saved), labelChecks: readLabelChecks(saved), installHintDismissed: readInstallHintDismissed(saved), photoConsent: readPhotoConsent(saved) }),
    },
  ),
);

export const todayLoad = (logs: readonly ConsumptionLog[], now = new Date()) =>
  logs.filter((l) => dayKey(l.consumedAt) === dayKey(now)).reduce((sum, l) => sum + l.totalScore, 0);

/** 오늘 kcal이 있는 기록(음식 사진으로 남긴 것)의 칼로리 합과 그 개수. 하나도 없으면 total은 null. */
export const todayKcal = (logs: readonly ConsumptionLog[], now = new Date()): { total: Range | null; count: number } => {
  const ranges = logs.filter((l) => l.kcal && dayKey(l.consumedAt) === dayKey(now)).map((l) => l.kcal!);
  return { total: sumRanges(ranges).total, count: ranges.length };
};

/** 오늘 같은 이름으로 남긴 기록 수. 먹은 양은 따지지 않는다. addLog의 알림과 카페·외식의 "오늘 n번 기록했습니다"가 함께 쓴다. */
export const todayCountOf = (logs: readonly ConsumptionLog[], name: string, now = new Date()) =>
  logs.filter((l) => l.name === name && dayKey(l.consumedAt) === dayKey(now)).length;

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => { if (e.key === KEY) pullOtherTab(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pullOtherTab(); });
}
