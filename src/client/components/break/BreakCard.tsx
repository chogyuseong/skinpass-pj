/**
 * 홈의 유제품 쉬기 8주(2026-12-28). HomeView가 아래 조각을 위에서부터 이 순서로 놓는다.
 *   쉬는 중: BreakHeader(물방울과 몇 주차·며칠째, 끝났으면 비교) → DairyQuestion → (아침 체크인) → WeekLine
 *   쉬기 전: (먹기 전에 확인, 아침 체크인 다음에) BreakIntro(일반 모드만). 2026-12-28 음식 사진부터 한 줄 카드이고, 자세한 설명은 시작 창(StartBreakSheet)에 있다.
 * - 날짜 계산은 모두 shared/engine/dairyBreak.ts의 함수로 한다. 화면에서 날짜를 따로 더하거나 빼지 않는다.
 * - 오늘은 lib/useToday.ts에서 받는다. 켜 둔 채 자정이 지나면 질문이 새 어제로 바뀌고, 답은 화면에 그려진 날(라벨의 날)로 저장한다.
 *   저장하지 못하면(그사이 날짜가 크게 바뀐 경우) 조용히 넘기지 않고 알린다.
 * - 물방울은 "56일 중 답한 날"을 뜻한다. 답이 늘 때만 방울이 떨어지고, 같은 날 답을 바꾸면 떨어지지 않는다(ui/LoadDrop.tsx의 count).
 *   dayKey를 시작한 날로 주어, 새로 시작하면 방울 없이 0부터 그린다.
 * - 빠진 날은 쉰 날로 세지 않고, 하루 먹었다고 처음부터 다시 하라고 하지 않는다. "실패"라는 말을 쓰지 않는다.
 * - 쉬는 중에 유제품 완전 차단을 켜도 진행 화면은 그대로다. 끝난 뒤 차단이 켜져 있으면 "새로 시작하기"를 보이지 않는다
 *   (처음 2주에 평소대로 유제품을 먹으라고 권하게 되기 때문이다).
 * - 비교 결과(BreakCompare)는 홈과 피부 로그가 함께 쓴다. 결과 옆의 "다른 이유이거나 우연일 수 있습니다"는 접지 않는다.
 * 확인할 테스트: tests/breakHome.test.tsx
 */

import { ChevronRight } from 'lucide-react';
import { BASELINE_DAYS, PROGRAM_DAYS, answeredDays, breakProgress, compareBreak, dairyQuestionDay, weekSummary, type CompareKind, type DairyBreak, type DayStatus } from '../../../shared/engine/dairyBreak.ts';
import type { SkinCheckin } from '../../../shared/types/domain.ts';
import { dayKey, dayLabel } from '../../lib/format.ts';
import { keyDate } from '../../lib/useToday.ts';
import { useSkinPassStore } from '../../store/useSkinPassStore.ts';
import { LoadDrop } from '../ui/LoadDrop.tsx';
import { DairyButtons } from './DairyButtons.tsx';

/** 체크인을 기기 날짜(dayKey)별 상태로. 하루에 하나만 남는 체크인을 그대로 옮긴다. */
export function skinDays(checkins: readonly SkinCheckin[]): DayStatus[] {
  return checkins.map((c) => ({ day: dayKey(c.checkedAt), status: c.status }));
}

/**
 * 쉬기 전(일반 모드)의 한 줄 카드. 차단 모드에서는 HomeView가 그리지 않는다.
 * "알아보기"는 시작 창을 연다. 2주·6주, 하루 두 번, 8주 뒤 비교, 유제품 때문인지 알려 주지 않는다는 말은 모두 그 창에 있다.
 */
export function BreakIntro({ onStart }: { onStart: () => void }) {
  return (
    <section aria-labelledby="break-intro-title" className="card flex flex-wrap items-center gap-x-4 gap-y-2 p-4">
      <div className="min-w-[min(100%,12rem)] flex-1">
        <h2 id="break-intro-title" className="font-semibold">유제품 쉬기 8주</h2>
        <p className="text-sm text-ink-secondary">원하면 유제품을 쉬며 내 피부 기록을 비교해 볼 수 있습니다</p>
      </div>
      <button type="button" onClick={onStart} className="btn-secondary min-h-11 shrink-0 px-4 text-sm">알아보기</button>
    </section>
  );
}

const HEADLINE: Record<CompareKind, string> = {
  fewer: '쉬는 동안 트러블이 적었습니다',
  more: '쉬는 동안 트러블이 더 많았습니다',
  similar: '쉬기 전과 비슷했습니다',
  fewCheckins: '피부 체크인이 적어 비교하지 않았습니다',
  alreadyLow: '쉬기 전에도 유제품을 거의 드시지 않아 비교하지 않았습니다',
  notRested: '유제품을 쉰 날이 적어 비교하지 않았습니다',
};
export const BREAK_CAVEAT = '수면, 스트레스, 생리 주기, 계절, 화장품처럼 다른 이유이거나 우연일 수 있습니다. 유제품 때문인지는 이 기록만으로 알 수 없습니다.';

/**
 * 8주 뒤의 비교. 비교한 경우(fewer·similar·more)만 횟수 줄과 안내를 보인다. 비교하지 않은 경우에도 사용자를 탓하지 않는다.
 * onRestart를 주고 차단 모드가 아니면 "새로 시작하기"를 보인다.
 */
export function BreakCompare({ b, onRestart }: { b: DairyBreak; onRestart?: () => void }) {
  const days = useSkinPassStore((s) => s.dairyDays);
  const checkins = useSkinPassStore((s) => s.checkins);
  const strict = useSkinPassStore((s) => s.profile.strictDairyFree);
  const r = compareBreak(b, days, skinDays(checkins));
  const compared = r.kind === 'fewer' || r.kind === 'similar' || r.kind === 'more';
  return (
    <div className="mt-3 border-t border-hairline pt-3">
      <p className="font-semibold">{HEADLINE[r.kind]}</p>
      {compared ? (
        <>
          <p className="mt-1 text-sm">평소 {r.before.total}번 중 {r.before.flares}번, 쉬는 동안 {r.after.total}번 중 {r.after.flares}번</p>
          <p className="mt-1 text-sm text-ink-secondary">{BREAK_CAVEAT}</p>
        </>
      ) : (
        <p className="mt-1 text-sm text-ink-secondary">8주 동안의 답과 체크인은 피부 로그에 그대로 남아 있습니다.</p>
      )}
      {onRestart && !strict && <button type="button" onClick={onRestart} className="btn-secondary mt-3 h-12 w-full text-sm">새로 시작하기</button>}
    </div>
  );
}

/** 물방울(56일 중 답한 날)과 몇 주차·며칠째. 끝났으면 그 아래에 비교를 보인다. 제목은 물방울 옆에 둔다(시작 안내 소개의 배치). */
export function BreakHeader({ b, todayKey, onRestart }: { b: DairyBreak; todayKey: string; onRestart: () => void }) {
  const days = useSkinPassStore((s) => s.dairyDays);
  const { dayNumber, week, phase } = breakProgress(b, todayKey);
  const answered = answeredDays(b, days);
  return (
    <section aria-labelledby="break-title" className="card p-4">
      {/* 글자를 키운 좁은 화면에서는 글자 칸이 물방울 아래로 내려간다. 물방울은 줄지 않고, "N일째"는 끊지 않는다. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="shrink-0">
          <LoadDrop load={answered} budget={PROGRAM_DAYS} count={answered} dayKey={b.startedOn} size={104} label={`유제품 쉬기 ${PROGRAM_DAYS}일 중 ${answered}일 기록`} />
        </div>
        <div className="min-w-[min(100%,7rem)] flex-1">
          {phase === 'done' ? (
            <h2 id="break-title" className="text-title font-bold tracking-[-0.02em]">유제품 쉬기 8주를 마쳤습니다</h2>
          ) : (
            <>
              <h2 id="break-title" className="text-sm font-semibold text-ink-secondary">유제품 쉬기 · {week}주차</h2>
              <p className="whitespace-nowrap text-title font-bold tracking-[-0.02em]">{dayNumber}일째</p>
              <p className="text-sm text-ink-secondary">{phase === 'baseline' ? '평소대로 먹는 기간' : '쉬는 기간'}</p>
            </>
          )}
        </div>
      </div>
      {phase === 'done' && <BreakCompare b={b} onRestart={onRestart} />}
    </section>
  );
}

/** 어제 유제품을 먹었는지. 첫날에는 묻지 않고, 58일째부터는 그리지 않는다. */
export function DairyQuestion({ b, todayKey }: { b: DairyBreak; todayKey: string }) {
  const answerDairy = useSkinPassStore((s) => s.answerDairy);
  const showToast = useSkinPassStore((s) => s.showToast);
  const day = dairyQuestionDay(b, todayKey);
  const value = useSkinPassStore((s) => (day ? s.dairyDays.find((d) => d.day === day)?.answer : undefined));
  if (day === null) {
    if (breakProgress(b, todayKey).phase !== 'baseline') return null;
    return <p className="card px-4 py-3 text-sm text-ink-secondary">유제품 질문은 내일 아침부터 시작합니다</p>;
  }
  // 화면에 그린 날(day)로 저장한다. 누르는 순간의 어제로 다시 계산하지 않는다.
  const label = dayLabel(day, keyDate(todayKey));
  return (
    <section aria-labelledby="dairy-q-title" className="card p-4">
      <h2 id="dairy-q-title" className="mb-3 font-semibold">{label} 유제품을 먹었나요?</h2>
      <DairyButtons value={value} labelledBy="dairy-q-title" onPick={(a) => { if (!answerDairy(day, a)) showToast('날짜가 바뀌어 저장하지 못했습니다. 다시 눌러 주세요.'); }} />
      <p role="status" className={value ? 'mt-3 text-sm text-ink-secondary' : 'sr-only'}>{value && '저장했습니다. 다시 누르면 바꿀 수 있습니다.'}</p>
    </section>
  );
}

/** 이번 주 요약 한 줄과 피부 로그로 가는 버튼. 끝난 뒤에는 비교가 대신한다. */
/**
 * 주 하나의 요약 글. 홈(WeekLine)과 피부 로그(BreakReport의 Weeks)가 같이 쓴다.
 * 모르는 것을 0이나 "없음"으로 말하지 않는다: 답이 없으면 "유제품 답 없음", 체크인이 없으면 "피부 체크인 없음", 둘 다 없으면 "기록 없음".
 * 1~2주(평소 기간)는 먹은 날을, 3주부터는 쉰 날을 센다.
 */
export function weekText(w: { week: number; answered: number; ate: number; rested: number; checkins: number; flares: number }): string {
  if (w.answered === 0 && w.checkins === 0) return '기록 없음';
  const dairy = w.answered === 0 ? '유제품 답 없음' : w.week * 7 <= BASELINE_DAYS ? `유제품 먹은 날 ${w.ate}일` : `쉰 날 ${w.rested}일`;
  const skin = w.checkins === 0 ? '피부 체크인 없음' : `트러블 ${w.flares}일`;
  return `${dairy} · ${skin}`;
}

export function WeekLine({ b, todayKey }: { b: DairyBreak; todayKey: string }) {
  const days = useSkinPassStore((s) => s.dairyDays);
  const checkins = useSkinPassStore((s) => s.checkins);
  const setTab = useSkinPassStore((s) => s.setTab);
  const { week, phase } = breakProgress(b, todayKey);
  if (phase === 'done') return null;
  const w = weekSummary(b, days, skinDays(checkins), week);
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 px-1">
      <p className="py-2 text-sm">이번 주: {weekText(w)}</p>
      <button type="button" onClick={() => setTab('log')} className="inline-flex min-h-11 items-center gap-0.5 text-sm font-semibold text-brand underline-offset-4 hover:underline">
        피부 로그 보기<ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
      </button>
    </div>
  );
}
