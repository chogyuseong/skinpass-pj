/**
 * 피부 로그: 오늘 부하, 아침 체크인, 트리거 리포트, 식단 기록.
 *
 * 지난 기록 고치기(고객 불편 분석 4번): 체크인은 최근 7일 중 날을 골라 넣고, 식단 기록은 시각을 눌러 바꾼다.
 * 기간과 검증은 store의 BACKFILL_DAYS, setLogTime, checkIn이 정한다. 확인할 테스트: tests/logging.test.tsx
 */

import { ChevronDown, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { MIN_CHECKINS, MIN_GROUP_SIZE, analyzeCorrelation } from '../../../shared/engine/correlationEngine.ts';
import type { ConsumptionLog, SkinStatus } from '../../../shared/types/domain.ts';
import { STATUS_LABEL, dayKey, dayLabel, timeLabel } from '../../lib/format.ts';
import { buildPreview } from '../../lib/previewData.ts';
import { portionLabel } from '../../lib/portion.ts';
import { backfillDays, useSkinPassStore } from '../../store/useSkinPassStore.ts';
import { keyDate, useToday } from '../../lib/useToday.ts';
import { Sheet } from '../ui/Sheet.tsx';
import { TriggerChart } from './TriggerChart.tsx';
import { ManualLogSheet } from './ManualLogSheet.tsx';

const STATUSES = Object.keys(STATUS_LABEL) as SkinStatus[];

function Report() {
  const logs = useSkinPassStore((s) => s.logs);
  const checkins = useSkinPassStore((s) => s.checkins);
  const [preview, setPreview] = useState(false);
  const report = useMemo(() => {
    const data = preview ? buildPreview() : { logs, checkins };
    return analyzeCorrelation(data.logs, data.checkins);
  }, [preview, logs, checkins]);
  const done = MIN_CHECKINS - report.remainingCheckins;
  return (
    <section className="card p-5" aria-labelledby="report-title">
      <h2 id="report-title" className="font-semibold">내 피부 트리거 리포트</h2>
      {preview && (
        <p className="mt-3 flex items-center justify-between gap-3 rounded-[var(--radius-control)] border border-caution-line bg-caution-tint pl-3 text-sm">
          예시 데이터로 만든 화면입니다
          <button type="button" onClick={() => setPreview(false)} className="min-h-11 shrink-0 px-3 font-semibold underline underline-offset-4">예시 지우기</button>
        </p>
      )}
      {!report.ready ? (
        <div className="mt-3">
          <p className="text-ink-secondary">체크인 {report.remainingCheckins}번을 더 하면 분석을 시작합니다.</p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-brand-tint" role="progressbar" aria-label="분석 준비" aria-valuemin={0} aria-valuemax={MIN_CHECKINS} aria-valuenow={done}>
            <div className="h-full rounded-full bg-brand" style={{ width: `${(done / MIN_CHECKINS) * 100}%` }} />
          </div>
          <p className="mt-1 text-sm text-ink-muted">{MIN_CHECKINS}번 중 {done}번</p>
        </div>
      ) : report.insights.length === 0 ? (
        <p className="mt-3 text-ink-secondary">트러블이 난 날과 맑은 날의 식단 기록이 모두 있어야 비교할 수 있습니다. 식단을 기록하며 체크인을 이어가 주세요.</p>
      ) : (
        <div className="mt-3">
          <p className="text-lg font-semibold">{report.topTrigger ? report.topTrigger.message : '아직 뚜렷한 트리거가 보이지 않습니다'}</p>
          {!report.topTrigger && <p className="mt-1 text-sm text-ink-secondary">식단 기록과 체크인을 이어가면 그때마다 다시 비교합니다. 트러블이 난 날과 맑은 날이 각각 {MIN_GROUP_SIZE}번은 있어야 합니다.</p>}
          <p className="mb-4 mt-1 text-sm text-ink-muted">트러블 {report.flareCount}번, 맑음 {report.clearCount}번을 비교했습니다.</p>
          <TriggerChart insights={report.insights} />
          <p className="mt-3 text-sm text-ink-secondary">수면, 스트레스, 생리 주기, 화장품처럼 기록하지 않은 이유일 수도 있습니다. 원인을 확정하는 결과가 아닙니다.</p>
        </div>
      )}
      {!preview && (
        <button type="button" onClick={() => setPreview(true)} className="btn-secondary mt-4 h-12 w-full text-sm">14일 예시 기록으로 리포트 미리보기</button>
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
  const now = new Date();
  const oldest = new Date(now);
  oldest.setDate(now.getDate() - 6);
  oldest.setHours(0, 0, 0, 0);
  function save() {
    // datetime-local 값은 시간대가 없어 기기 시간대로 읽힌다.
    // 칸을 비우면 읽을 수 없는 날짜가 되어 toISOString()이 RangeError를 냈다(QA-03). 저장소에 넘기기 전에 거른다.
    const at = new Date(value);
    if (!Number.isNaN(at.getTime()) && setLogTime(log.id, at.toISOString())) onClose();
    else setError(true);
  }
  return (
    <Sheet label="먹은 시각 바꾸기" onClose={onClose}>
      <div className="p-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
        <div className="flex items-start justify-between gap-4">
          <h2 className="text-lg font-semibold">{log.name}</h2>
          <button type="button" onClick={onClose} aria-label="닫기" className="-mr-3 -mt-2 grid size-11 shrink-0 place-items-center"><X size={20} strokeWidth={1.5} /></button>
        </div>
        <label className="mt-3 block text-sm font-semibold" htmlFor="log-time">먹은 시각</label>
        <input id="log-time" type="datetime-local" value={value} min={localInput(oldest)} max={localInput(now)} onChange={(e) => { setValue(e.target.value); setError(false); }}
          className="mt-1 h-12 w-full rounded-[var(--radius-control)] border border-hairline px-3" />
        <p className="mt-1 text-sm text-ink-secondary">최근 7일 안의 지난 시각으로 바꿀 수 있습니다. 피부 트리거 분석은 먹은 시각을 기준으로 합니다.</p>
        {error && <p role="alert" className="mt-2 text-sm text-high">최근 7일 안의 지난 시각을 골라 주세요.</p>}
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
  const groups = useMemo(() => {
    const map = new Map<string, ConsumptionLog[]>();
    for (const log of [...logs].sort((a, b) => b.consumedAt.localeCompare(a.consumedAt))) {
      const key = dayKey(log.consumedAt);
      map.set(key, [...(map.get(key) ?? []), log]);
    }
    return [...map].slice(0, 14);
  }, [logs]);
  return (
    <div className="space-y-4 px-5 py-5">
      <section className="card p-5" aria-labelledby="checkin-title">
        <h2 id="checkin-title" className="font-semibold">{isToday ? '오늘 아침 피부는 어떤가요' : `${label} 아침 피부는 어땠나요`}</h2>
        {/* 빠뜨린 날을 채울 수 있게 최근 7일 중 날을 고른다. 체크인한 날은 이름 아래에 표시한다. */}
        {/* 스크롤바는 숨기고(index.css의 scrollbar-none) 밀어서 넘기는 동작만 남긴다. */}
        <div className="scrollbar-none -mx-5 mt-3 flex gap-2 overflow-x-auto px-5 pb-1" role="group" aria-label="체크인할 날">
          {days.map((key) => (
            <button key={key} type="button" aria-pressed={day === key} onClick={() => setPicked(key === today ? null : key)}
              className={`flex min-h-11 shrink-0 flex-col items-center justify-center rounded-full border px-4 text-sm ${day === key ? 'border-brand bg-brand font-semibold text-white' : 'border-hairline bg-surface text-ink-secondary'}`}>
              {dayLabel(key)}
              {checked.has(key) && <span className={`text-2xs ${day === key ? 'text-white/80' : 'text-ink-muted'}`}><span className="sr-only"> </span>체크인함</span>}
            </button>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-4 overflow-hidden rounded-[var(--radius-control)] border border-hairline" role="group" aria-labelledby="checkin-title">
          {STATUSES.map((s) => (
            <button key={s} type="button" aria-pressed={status === s} onClick={() => checkIn(s, isToday ? undefined : day)}
              className={`min-h-12 border-r border-hairline px-1 text-sm last:border-r-0 ${status === s ? 'bg-ink font-semibold text-white' : ''}`}>{STATUS_LABEL[s]}</button>
          ))}
        </div>
        {status && <p className="mt-2 text-sm text-ink-muted" role="status">{label} 체크인을 저장했습니다. 다시 누르면 바꿀 수 있습니다.</p>}
      </section>
      <Report />
      <section aria-labelledby="log-title">
        <div className="flex items-center justify-between pr-0">
          <h2 id="log-title" className="font-semibold">식단 기록</h2>
          {/* 바코드나 메뉴로 찾을 수 없는 음식(집밥 등)도 기록을 이어갈 수 있게 한다. */}
          <button type="button" onClick={() => setManual(true)} className="min-h-11 px-2 text-sm font-semibold underline underline-offset-4">직접 기록</button>
        </div>
        {groups.length === 0 && <p className="card mt-2 p-5 text-ink-secondary">아직 기록이 없습니다. 상품을 스캔하거나 메뉴를 골라 첫 식단을 남겨 보세요. 집밥처럼 찾을 수 없는 음식은 "직접 기록"으로 남깁니다.</p>}
        {groups.map(([key, items]) => (
          <div key={key} className="mt-3">
            <h3 className="flex justify-between px-1 py-1 text-sm text-ink-muted"><span>{dayLabel(key)}</span><span>{items.reduce((s, l) => s + l.totalScore, 0)}pt</span></h3>
            <ul className="card divide-y divide-hairline overflow-hidden">
              {items.map((log) => (
                <li key={log.id} className="flex min-h-14 items-center gap-3 pl-4">
                  <span className="min-w-0 flex-1">
                    <span className="block">{log.portion && log.portion !== 1 ? `${log.name} · ${portionLabel(log.portion)}` : log.name}</span>
                    {/* 시각을 눌러 먹은 시각을 바꾼다. 나중에 기록한 식사도 실제 시각으로 분석하기 위해서다. */}
                    <button type="button" onClick={() => setEditing(log)} aria-label={`${log.name} 먹은 시각 바꾸기`} className="inline-flex min-h-11 items-center gap-1 text-sm text-ink-muted underline underline-offset-4">
                      {timeLabel(log.consumedAt)}<ChevronDown size={14} strokeWidth={1.5} aria-hidden="true" />
                    </button>
                  </span>
                  <span className="font-semibold">{log.totalScore}</span>
                  <button type="button" onClick={() => removeLog(log.id)} aria-label={`${log.name} 기록 삭제`} className="grid size-11 place-items-center text-ink-muted"><Trash2 size={20} strokeWidth={1.5} /></button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
      {manual && <ManualLogSheet onClose={() => setManual(false)} />}
      {editing && <LogTimeSheet log={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
