/**
 * 피부 로그의 유제품 쉬기 8주(2026-12-28).
 * - PastDairyQuestion: 체크인할 날로 지난 날을 고르면 그날 유제품을 먹었는지 묻는다. 답은 고른 날에 저장한다.
 *   오늘, 쉬기의 1~56일째가 아닌 날, 쉬기 전에는 보이지 않는다(빠뜨린 날은 지난 7일까지 여기서 채운다).
 * - BreakReport: 1주부터 이번 주까지의 주별 요약(BreakCard.tsx의 weekText, 홈과 같은 글), 끝난 뒤의 비교(홈과 같은 BreakCompare),
 *   그만두기(8주를 마친 뒤에는 "마친 기록 치우기").
 *   그만두면 쉬기만 없어지고 답과 체크인은 지우지 않는다. 되돌릴 수 없는 동작은 아니지만 진행이 사라지므로 확인을 받고, 처음 포커스는 취소에 둔다.
 * 날짜 계산은 shared/engine/dairyBreak.ts의 함수로만 한다. 확인할 테스트: tests/breakReport.test.tsx
 */

import { useState } from 'react';
import { PROGRAM_DAYS, breakProgress, dayNumber, weekSummary, type DairyBreak } from '../../../shared/engine/dairyBreak.ts';
import { dayLabel } from '../../lib/format.ts';
import { keyDate } from '../../lib/useToday.ts';
import { useSkinPassStore } from '../../store/useSkinPassStore.ts';
import { Sheet } from '../ui/Sheet.tsx';
import { BreakCompare, skinDays, weekText } from './BreakCard.tsx';
import { DairyButtons } from './DairyButtons.tsx';
import { StartBreakSheet } from './StartBreakSheet.tsx';

/** 고른 지난 날(day)의 유제품 질문. 오늘이거나 쉬기의 1~56일째가 아니면 그리지 않는다. */
export function PastDairyQuestion({ day, todayKey }: { day: string; todayKey: string }) {
  const b = useSkinPassStore((s) => s.dairyBreak);
  const value = useSkinPassStore((s) => s.dairyDays.find((d) => d.day === day)?.answer);
  const answerDairy = useSkinPassStore((s) => s.answerDairy);
  const showToast = useSkinPassStore((s) => s.showToast);
  const n = b ? dayNumber(b, day) : 0;
  if (!b || day === todayKey || n < 1 || n > PROGRAM_DAYS) return null;
  return (
    <div className="mt-4 border-t border-hairline pt-4">
      <h3 id="past-dairy-title" className="mb-3 font-semibold">{dayLabel(day, keyDate(todayKey))} 유제품을 먹었나요?</h3>
      <DairyButtons value={value} labelledBy="past-dairy-title" onPick={(a) => { if (!answerDairy(day, a)) showToast('날짜가 바뀌어 저장하지 못했습니다. 다시 눌러 주세요.'); }} />
    </div>
  );
}

// 쉬는 중에는 "그만두기", 8주를 마친 뒤에는 "마친 기록 치우기"다(2026-12-28 검토). 어느 쪽도 지워지는 것이 없어 빨강을 쓰지 않는다.
const STOP_TEXT = {
  running: { button: '그만두기', label: '유제품 쉬기 그만두기', title: '유제품 쉬기를 그만둘까요', body: '지금까지의 답과 체크인은 지워지지 않습니다. 언제든 새로 시작할 수 있습니다.', ok: '그만두기' },
  done: { button: '마친 기록 치우기', label: '마친 유제품 쉬기를 치울까요', title: '마친 유제품 쉬기를 치울까요', body: '홈과 피부 로그에서 이 카드가 사라집니다. 지금까지의 답과 체크인은 지워지지 않습니다.', ok: '치우기' },
} as const;

function StopSheet({ text, onClose }: { text: (typeof STOP_TEXT)[keyof typeof STOP_TEXT]; onClose: () => void }) {
  const stopBreak = useSkinPassStore((s) => s.stopBreak);
  return (
    <Sheet label={text.label} onClose={onClose}>
      <div className="p-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
        <h2 className="text-lg font-semibold">{text.title}</h2>
        <p className="mt-1 text-ink-secondary">{text.body}</p>
        <div className="mt-4 grid grid-cols-2 gap-2">
          {/* 처음 포커스는 진행을 지키는 쪽(취소)에 둔다(ui/Sheet.tsx가 data-autofocus를 읽는다). */}
          <button type="button" data-autofocus onClick={onClose} className="btn-secondary h-12">취소</button>
          <button type="button" onClick={() => { stopBreak(); onClose(); }} className="btn-secondary h-12">{text.ok}</button>
        </div>
      </div>
    </Sheet>
  );
}

function Weeks({ b, todayKey }: { b: DairyBreak; todayKey: string }) {
  const days = useSkinPassStore((s) => s.dairyDays);
  const checkins = useSkinPassStore((s) => s.checkins);
  const skin = skinDays(checkins);
  const { week } = breakProgress(b, todayKey);
  return (
    <ul aria-label="주별 기록" className="mt-3 divide-y divide-hairline text-sm">
      {Array.from({ length: week }, (_, i) => weekSummary(b, days, skin, i + 1)).map((w) => (
        <li key={w.week} className="py-2">
          {w.week}주 · {weekText(w)}
        </li>
      ))}
    </ul>
  );
}

export function BreakReport({ todayKey }: { todayKey: string }) {
  const b = useSkinPassStore((s) => s.dairyBreak);
  const [stopping, setStopping] = useState(false);
  const [restarting, setRestarting] = useState(false);
  if (!b) return null;
  const { phase } = breakProgress(b, todayKey);
  const stopText = STOP_TEXT[phase === 'done' ? 'done' : 'running'];
  return (
    <section aria-labelledby="break-report-title" className="card p-5">
      <h2 id="break-report-title" className="font-semibold">유제품 쉬기 8주</h2>
      <Weeks b={b} todayKey={todayKey} />
      {phase === 'done' && <BreakCompare b={b} onRestart={() => setRestarting(true)} />}
      <button type="button" onClick={() => setStopping(true)} className="mt-2 min-h-11 text-sm font-semibold text-ink-secondary underline underline-offset-4">{stopText.button}</button>
      {stopping && <StopSheet text={stopText} onClose={() => setStopping(false)} />}
      {restarting && <StartBreakSheet onClose={() => setRestarting(false)} />}
    </section>
  );
}
