/**
 * 피부 로그: 오늘 피부 부하(TodayLoad.tsx, 2026-12-28에 홈에서 옮김), 아침 체크인, 피부 사진(skinPhoto/SkinPhotoCard.tsx), 트리거 리포트, 식단 기록. 체크인의 네 버튼은 홈과 같은 것을 쓴다(CheckinButtons.tsx).
 * 분석 준비 막대와 리포트 막대는 차오르며 나타나고(.fill-x), 식단 기록에는 목록과 같은 종류 그림이 붙는다(2026-12-25).
 *
 * 지난 기록 고치기(고객 불편 분석 4번): 체크인은 최근 7일 중 날을 골라 넣고, 식단 기록은 시각을 눌러 바꾼다.
 * 식단 기록 줄: 직접 기록의 "잘 모르겠음"은 점수 대신 "모름"을 보인다(QA-25). 예시 리포트의 문장은 "예시 기록에서는"으로 시작한다(QA-30).
 * 유제품 쉬기 중이면 고른 지난 날의 유제품 질문과 주별 요약·비교·그만두기(break/BreakReport.tsx)가 체크인 아래에 온다(2026-12-28).
 * 기간과 검증은 store의 BACKFILL_DAYS, setLogTime, checkIn이 정한다. 확인할 테스트: tests/logging.test.tsx
 */

import { ChevronDown, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { MIN_CHECKINS, MIN_GROUP_SIZE, analyzeCorrelation } from '../../../shared/engine/correlationEngine.ts';
import type { ConsumptionLog } from '../../../shared/types/domain.ts';
import { dayKey, dayLabel, timeLabel } from '../../lib/format.ts';
import { buildPreview } from '../../lib/previewData.ts';
import { PHOTO_LOG_SUFFIX, portionLabel } from '../../lib/portion.ts';
import { backfillDays, useSkinPassStore } from '../../store/useSkinPassStore.ts';
import { keyDate, useToday } from '../../lib/useToday.ts';
import { Sheet } from '../ui/Sheet.tsx';
import { TriggerChart } from './TriggerChart.tsx';
import { ManualLogSheet } from './ManualLogSheet.tsx';
import { CheckinButtons } from './CheckinButtons.tsx';
import { TodayLoad } from './TodayLoad.tsx';
import { SkinPhotoCard } from '../skinPhoto/SkinPhotoCard.tsx';
import { BreakReport, PastDairyQuestion } from '../break/BreakReport.tsx';
import { FoodIcon } from '../ui/FoodIcon.tsx';
import { foodArt } from '../../lib/foodKind.ts';
import { logFoodItem } from '../../lib/logFood.ts';

/** 식단 기록을 한 번에 더 보여 주는 기록 있는 날 수 */
const DAYS_PER_PAGE = 14;

function Report() {
  const logs = useSkinPassStore((s) => s.logs);
  const checkins = useSkinPassStore((s) => s.checkins);
  // 홈의 "예시 리포트"·"리포트 보기"로 열었으면 리포트로 바로 내려간다(store의 openReport).
  const opened = useSkinPassStore((s) => s.reportOpen);
  const [preview, setPreview] = useState(opened === 'preview');
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!opened) return;
    titleRef.current?.scrollIntoView?.({ block: 'start' });
    titleRef.current?.focus({ preventScroll: true });
  }, [opened]);
  const report = useMemo(() => {
    const data = preview ? buildPreview() : { logs, checkins };
    // 예시 기록이면 "내 기록에서는" 대신 "예시 기록에서는"이라고 말한다(QA-30).
    return analyzeCorrelation(data.logs, data.checkins, { example: preview });
  }, [preview, logs, checkins]);
  const done = MIN_CHECKINS - report.remainingCheckins;
  return (
    <section className="card p-5" aria-labelledby="report-title">
      <h2 id="report-title" ref={titleRef} tabIndex={-1} className="scroll-mt-5 font-semibold outline-none">내 피부 트리거 리포트</h2>
      {preview && (
        <p className="mt-3 flex items-center justify-between gap-3 rounded-[var(--radius-control)] border border-caution-line bg-caution-tint pl-3 text-sm">
          예시 데이터로 만든 화면입니다
          <button type="button" onClick={() => { setPreview(false); titleRef.current?.focus(); }} className="min-h-11 shrink-0 px-3 font-semibold underline underline-offset-4">예시 지우기</button>
        </p>
      )}
      {!report.ready ? (
        <div className="mt-3">
          <p className="text-ink-secondary">체크인 {report.remainingCheckins}번을 더 하면 분석을 시작합니다.</p>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-brand-tint" role="progressbar" aria-label="분석 준비" aria-valuemin={0} aria-valuemax={MIN_CHECKINS} aria-valuenow={done}>
            <div className="fill-x h-full rounded-full bg-brand" style={{ width: `${(done / MIN_CHECKINS) * 100}%` }} />
          </div>
          <p className="mt-1 text-sm text-ink-muted">{MIN_CHECKINS}번 중 {done}번</p>
        </div>
      ) : report.insights.length === 0 ? (
        <p className="mt-3 text-ink-secondary">트러블이 난 날과 맑은 날의 식단 기록이 모두 있어야 비교할 수 있습니다. 식단을 기록하며 체크인을 이어가 주세요.</p>
      ) : (
        <div className="mt-3">
          <p className="text-lg font-semibold">{report.topTrigger ? report.topTrigger.message : '아직 뚜렷한 트리거가 보이지 않습니다'}</p>
          {/* 날 수를 채웠는데도 "각각 4번은 있어야 합니다"를 보여 주면 기록이 부족한 것처럼 읽힌다(QA-06). 채웠으면 차이가 우연과 구분될 만큼 크지 않았다고 알린다. */}
          {!report.topTrigger && (
            <p className="mt-1 text-sm text-ink-secondary">
              {report.flareCount >= MIN_GROUP_SIZE && report.clearCount >= MIN_GROUP_SIZE
                ? '트러블이 난 날과 맑은 날의 식단 차이가 우연으로도 생길 수 있는 정도여서 트리거로 보지 않았습니다. 식단 기록과 체크인을 이어가면 그때마다 다시 비교합니다.'
                : `식단 기록과 체크인을 이어가면 그때마다 다시 비교합니다. 트러블이 난 날과 맑은 날이 각각 ${MIN_GROUP_SIZE}번은 있어야 합니다.`}
            </p>
          )}
          <p className="mb-4 mt-1 text-sm text-ink-muted">트러블 {report.flareCount}번, 맑음 {report.clearCount}번을 비교했습니다.</p>
          <TriggerChart insights={report.insights} />
          <p className="mt-3 text-sm text-ink-secondary">수면, 스트레스, 생리 주기, 화장품처럼 기록하지 않은 이유일 수도 있습니다. 원인을 확정하는 결과가 아닙니다.</p>
        </div>
      )}
      {/* 누른 버튼이 사라져 포커스가 body로 떨어지지 않게 리포트 제목으로 옮긴다(QA-05). */}
      {!preview && (
        <button type="button" onClick={() => { setPreview(true); titleRef.current?.focus(); }} className="btn-secondary mt-4 h-12 w-full text-sm">14일 예시 기록으로 리포트 미리보기</button>
      )}
    </section>
  );
}

// datetime-local 입력의 값(기기 시간대, 분 단위)
const localInput = (d: Date) => `${dayKey(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** 먹은 시각을 바꾸는 창. 받을 수 없는 시각이면 창을 닫지 않고 이유를 알린다. */
function LogTimeSheet({ log, onClose }: { log: ConsumptionLog; onClose: () => void }) {
  const setLogTime = useSkinPassStore((s) => s.setLogTime);
  const [value, setValue] = useState(() => localInput(new Date(log.consumedAt)));
  const [error, setError] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const now = new Date();
  const oldest = new Date(now);
  oldest.setDate(now.getDate() - 6);
  oldest.setHours(0, 0, 0, 0);
  function save() {
    // datetime-local 값은 시간대가 없어 기기 시간대로 읽힌다.
    // 칸을 비우면 읽을 수 없는 날짜가 되어 toISOString()이 RangeError를 냈다(QA-03). 저장소에 넘기기 전에 거른다.
    const at = new Date(value);
    if (!Number.isNaN(at.getTime()) && setLogTime(log.id, at.toISOString())) return onClose();
    // 오류를 입력 칸과 연결하고 입력 칸으로 포커스를 옮긴다(QA-09).
    setError(true);
    input.current?.focus();
  }
  return (
    <Sheet label="먹은 시각 바꾸기" onClose={onClose}>
      <div className="p-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
        <div className="flex items-start justify-between gap-4">
          <h2 className="text-lg font-semibold">{log.name}</h2>
          <button type="button" onClick={onClose} aria-label="닫기" className="-mr-3 -mt-2 grid size-11 shrink-0 place-items-center"><X size={20} strokeWidth={1.5} /></button>
        </div>
        <label className="mt-3 block text-sm font-semibold" htmlFor="log-time">먹은 시각</label>
        <input ref={input} id="log-time" type="datetime-local" aria-invalid={error || undefined} aria-describedby={error ? 'log-time-hint log-time-error' : 'log-time-hint'} value={value} min={localInput(oldest)} max={localInput(now)} onChange={(e) => { setValue(e.target.value); setError(false); }}
          className="mt-1 h-12 w-full rounded-[var(--radius-control)] border border-hairline px-3" />
        <p id="log-time-hint" className="mt-1 text-sm text-ink-secondary">최근 7일 안의 지난 시각으로 바꿀 수 있습니다. 피부 트리거 분석은 먹은 시각을 기준으로 합니다.</p>
        {error && <p id="log-time-error" role="alert" className="mt-2 text-sm text-high">최근 7일 안의 지난 시각을 골라 주세요.</p>}
        <button type="button" onClick={save} className="btn-primary mt-4 h-12 w-full">저장</button>
      </div>
    </Sheet>
  );
}

export function SkinLogView() {
  const logs = useSkinPassStore((s) => s.logs);
  const checkins = useSkinPassStore((s) => s.checkins);
  const checkIn = useSkinPassStore((s) => s.checkIn);
  const removeLog = useSkinPassStore((s) => s.removeLog);
  const today = useToday();
  const days = backfillDays(keyDate(today));
  // 고른 날. 오늘을 고른 상태는 null로 둔다. 그래야 켜 둔 채 날짜가 바뀌면 새 오늘로 따라가고(QA-01),
  // 일부러 고른 지난 날은 7일 안에 있는 동안 그대로 남는다(벗어나면 오늘로).
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked !== null && picked !== today && days.includes(picked) ? picked : today;
  const checked = new Map(checkins.map((c) => [dayKey(c.checkedAt), c.status]));
  const status = checked.get(day);
  const isToday = day === today;
  const label = dayLabel(day);
  const [editing, setEditing] = useState<ConsumptionLog | null>(null);
  const [manual, setManual] = useState(false);
  // 보여 줄 기록 있는 날 수. 처음엔 14일이고 "이전 기록 더 보기"로 14일씩 늘린다(QA-07). 전에는 나머지가 말없이 숨었다.
  const [dayLimit, setDayLimit] = useState(DAYS_PER_PAGE);
  const logTitle = useRef<HTMLHeadingElement>(null);
  const allGroups = useMemo(() => {
    const map = new Map<string, ConsumptionLog[]>();
    for (const log of [...logs].sort((a, b) => b.consumedAt.localeCompare(a.consumedAt))) {
      const key = dayKey(log.consumedAt);
      map.set(key, [...(map.get(key) ?? []), log]);
    }
    return [...map];
  }, [logs]);
  const groups = allGroups.slice(0, dayLimit);
  return (
    // 넓은 화면(wide)에서는 왼쪽에 오늘과 체크인, 오른쪽에 리포트와 식단 기록을 둔다.
    <div className="space-y-4 px-5 py-5 wide:grid wide:grid-cols-2 wide:items-start wide:gap-5 wide:space-y-0">
      <div className="min-w-0 space-y-4">
        <TodayLoad todayKey={today} />
        <section className="card p-5" aria-labelledby="checkin-title">
          <h2 id="checkin-title" className="font-semibold">{isToday ? '오늘 아침 피부는 어떤가요' : `${label} 아침 피부는 어땠나요`}</h2>
          {/* 빠뜨린 날을 채울 수 있게 최근 7일 중 날을 고른다. 체크인한 날은 이름 아래에 표시한다. */}
          {/* 스크롤바는 숨기고(index.css의 scrollbar-none) 밀어서 넘기는 동작만 남긴다. */}
          {/* relative: 없으면 안의 sr-only(absolute) 글자가 이 줄 밖으로 새어 나와 main이 가로로 넓어진다(390px 화면에서 375 → 630). */}
          <div className="scrollbar-none relative -mx-5 mt-3 flex gap-2 overflow-x-auto px-5 pb-1" role="group" aria-label="체크인할 날">
            {days.map((key) => (
              <button key={key} type="button" aria-pressed={day === key} onClick={() => setPicked(key === today ? null : key)}
                className={`flex min-h-11 shrink-0 flex-col items-center justify-center rounded-full border px-4 text-sm ${day === key ? 'border-brand bg-brand font-semibold text-white' : 'border-hairline bg-surface text-ink-secondary'}`}>
                {dayLabel(key)}
                {checked.has(key) && <span className={`text-2xs ${day === key ? 'text-white/80' : 'text-ink-muted'}`}><span className="sr-only"> </span>체크인함</span>}
              </button>
            ))}
          </div>
          <div className="mt-3"><CheckinButtons value={status} onPick={(s) => checkIn(s, isToday ? undefined : day)} labelledBy="checkin-title" /></div>
          {status && <p className="mt-2 text-sm text-ink-muted" role="status">{label} 체크인을 저장했습니다. 다시 누르면 바꿀 수 있습니다.</p>}
          {/* 유제품 쉬기 중에 지난 날을 고르면 그날 유제품을 먹었는지도 묻는다(빠뜨린 날 채우기). 오늘은 홈이 묻는다. */}
          <PastDairyQuestion day={day} todayKey={today} />
        </section>
        {/* 피부 사진은 체크인 바로 아래에 둔다. 사진은 이 기기(IndexedDB)에만 있다(lib/skinPhotos.ts). */}
        <SkinPhotoCard />
      </div>
      <div className="min-w-0 space-y-4">
        <BreakReport todayKey={today} />
        <Report />
        <section aria-labelledby="log-title">
          <div className="flex items-center justify-between pr-0">
            <h2 id="log-title" ref={logTitle} tabIndex={-1} className="font-semibold outline-none">식단 기록</h2>
            {/* 바코드나 메뉴로 찾을 수 없는 음식(집밥 등)도 기록을 이어갈 수 있게 한다. */}
            <button type="button" onClick={() => setManual(true)} className="min-h-11 px-2 text-sm font-semibold underline underline-offset-4">직접 기록</button>
          </div>
          {groups.length === 0 && <p className="card mt-2 p-5 text-ink-secondary">아직 기록이 없습니다. 상품을 스캔하거나 메뉴를 골라 첫 식단을 남겨 보세요. 집밥처럼 찾을 수 없는 음식은 "직접 기록"으로 남깁니다.</p>}
          {groups.map(([key, items]) => (
            <div key={key} className="mt-3">
              <h3 className="flex justify-between px-1 py-1 text-sm text-ink-muted"><span>{dayLabel(key)}</span><span>{items.every((l) => l.unknown) ? '모름' : `${items.reduce((s, l) => s + l.totalScore, 0)}pt`}</span></h3>
              <ul className="card divide-y divide-hairline overflow-hidden">
                {items.map((log) => (
                  // py-2: 위아래 여백이 없어 두 줄 이름이 카드 위쪽 선에 붙었다(QA-28, 2027-01-01).
                  // flex-wrap과 이름 칸의 최소 너비: 320px·글자 200%에서 이름 칸이 한 글자 폭으로 줄어 세로로 늘어섰다. 좁으면 점수와 지우기가 아랫줄 오른쪽으로 내려간다.
                  <li key={log.id} className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 py-2 pl-3">
                    {/* 종류 그림(ui/FoodIcon.tsx). 이름으로 내장 상품·메뉴를 찾아 목록과 같은 그림을 쓴다(lib/logFood.ts). 화면 읽기에서는 숨긴다. */}
                    <FoodIcon {...foodArt(logFoodItem(log.name))} size={36} />
                    <span className="min-w-[min(100%,5rem)] flex-1">
                      <span className="block">{log.portion && log.portion !== 1 ? `${log.name} · ${portionLabel(log.portion, log.name.endsWith(PHOTO_LOG_SUFFIX))}` : log.name}</span>
                      {/* 시각을 눌러 먹은 시각을 바꾼다. 나중에 기록한 식사도 실제 시각으로 분석하기 위해서다. */}
                      <button type="button" onClick={() => setEditing(log)} aria-label={`${log.name} 먹은 시각 바꾸기`} className="inline-flex min-h-11 items-center gap-1 text-sm text-ink-muted underline underline-offset-4">
                        {timeLabel(log.consumedAt)}<ChevronDown size={14} strokeWidth={1.5} aria-hidden="true" />
                      </button>
                    </span>
                    {/* "잘 모르겠음"으로 남긴 직접 기록은 0 대신 "모름"을 보인다(QA-25). 점수가 0이라 그날 합계에도 더해지지 않는다. */}
                    <span className="ml-auto shrink-0 whitespace-nowrap font-semibold">{log.unknown ? '모름' : log.totalScore}</span>
                    {/* 지운 버튼이 사라져 포커스가 body로 떨어지지 않게 "식단 기록" 제목으로 옮긴다(QA-05). */}
                    <button type="button" onClick={() => { removeLog(log.id); logTitle.current?.focus(); }} aria-label={`${log.name} 기록 삭제`} className="grid size-11 place-items-center text-ink-muted"><Trash2 size={20} strokeWidth={1.5} /></button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {allGroups.length > groups.length && (
            <button type="button" onClick={() => setDayLimit((n) => n + DAYS_PER_PAGE)} className="btn-secondary mt-3 h-12 w-full text-sm">이전 기록 더 보기</button>
          )}
        </section>
      </div>
      {manual && <ManualLogSheet onClose={() => setManual(false)} />}
      {editing && <LogTimeSheet log={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
