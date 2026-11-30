/**
 * 피부 로그: 오늘 부하, 아침 체크인, 트리거 리포트, 식단 기록.
 */

import { Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { MIN_CHECKINS, analyzeCorrelation } from '../../../shared/engine/correlationEngine.ts';
import type { ConsumptionLog, SkinStatus } from '../../../shared/types/domain.ts';
import { STATUS_LABEL, dayKey, dayLabel, timeLabel } from '../../lib/format.ts';
import { buildPreview } from '../../lib/previewData.ts';
import { useSkinPassStore } from '../../store/useSkinPassStore.ts';
import { LoadStrip } from '../scanner/ScannerView.tsx';
import { TriggerChart } from './TriggerChart.tsx';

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
    <section className="px-4 py-5" aria-labelledby="report-title">
      <h2 id="report-title" className="font-semibold">내 피부 트리거 리포트</h2>
      {preview && (
        <p className="mt-3 flex items-center justify-between gap-3 border border-caution bg-caution-tint pl-3 text-sm">
          예시 데이터로 만든 화면입니다
          <button type="button" onClick={() => setPreview(false)} className="min-h-11 shrink-0 px-3 font-semibold underline underline-offset-4">예시 지우기</button>
        </p>
      )}
      {!report.ready ? (
        <div className="mt-3">
          <p className="text-ink-secondary">체크인 {report.remainingCheckins}번을 더 하면 분석을 시작합니다.</p>
          <div className="mt-3 grid grid-cols-3 gap-0.5" role="progressbar" aria-label="분석 준비" aria-valuemin={0} aria-valuemax={MIN_CHECKINS} aria-valuenow={done}>
            {Array.from({ length: MIN_CHECKINS }, (_, i) => <span key={i} className={`h-[3px] ${i < done ? 'bg-ink' : 'bg-hairline'}`} />)}
          </div>
        </div>
      ) : report.insights.length === 0 ? (
        <p className="mt-3 text-ink-secondary">트러블이 난 날과 맑은 날의 식단 기록이 모두 있어야 비교할 수 있습니다. 식단을 기록하며 체크인을 이어가 주세요.</p>
      ) : (
        <div className="mt-3">
          <p className="text-lg font-semibold">{report.topTrigger ? report.topTrigger.message : '아직 뚜렷한 트리거가 보이지 않습니다'}</p>
          <p className="mb-4 mt-1 text-sm text-ink-muted">트러블 {report.flareCount}번, 맑음 {report.clearCount}번을 비교했습니다. 원인을 확정하는 결과는 아닙니다.</p>
          <TriggerChart insights={report.insights} />
        </div>
      )}
      {!preview && (
        <button type="button" onClick={() => setPreview(true)} className="mt-4 h-11 w-full border border-hairline text-sm font-semibold">14일 예시 기록으로 리포트 미리보기</button>
      )}
    </section>
  );
}

export function SkinLogView() {
  const logs = useSkinPassStore((s) => s.logs);
  const checkins = useSkinPassStore((s) => s.checkins);
  const checkIn = useSkinPassStore((s) => s.checkIn);
  const removeLog = useSkinPassStore((s) => s.removeLog);
  const today = checkins.find((c) => dayKey(c.checkedAt) === dayKey(new Date()))?.status;
  const groups = useMemo(() => {
    const map = new Map<string, ConsumptionLog[]>();
    for (const log of [...logs].sort((a, b) => b.consumedAt.localeCompare(a.consumedAt))) {
      const key = dayKey(log.consumedAt);
      map.set(key, [...(map.get(key) ?? []), log]);
    }
    return [...map].slice(0, 14);
  }, [logs]);
  return (
    <div className="divide-y divide-hairline">
      <LoadStrip />
      <section className="px-4 py-5" aria-labelledby="checkin-title">
        <h2 id="checkin-title" className="font-semibold">오늘 아침 피부는 어떤가요</h2>
        <div className="mt-3 grid grid-cols-4 border border-hairline" role="group" aria-labelledby="checkin-title">
          {STATUSES.map((s) => (
            <button key={s} type="button" aria-pressed={today === s} onClick={() => checkIn(s)}
              className={`min-h-12 border-r border-hairline px-1 text-sm last:border-r-0 ${today === s ? 'bg-ink font-semibold text-white' : ''}`}>{STATUS_LABEL[s]}</button>
          ))}
        </div>
        {today && <p className="mt-2 text-sm text-ink-muted" role="status">오늘 체크인을 저장했습니다. 다시 누르면 바꿀 수 있습니다.</p>}
      </section>
      <Report />
      <section className="py-5" aria-labelledby="log-title">
        <h2 id="log-title" className="px-4 font-semibold">식단 기록</h2>
        {groups.length === 0 && <p className="px-4 pt-3 text-ink-secondary">아직 기록이 없습니다. 상품을 스캔하거나 메뉴를 골라 첫 식단을 남겨 보세요.</p>}
        {groups.map(([key, items]) => (
          <div key={key} className="mt-3">
            <h3 className="flex justify-between px-4 py-1 text-sm text-ink-muted"><span>{dayLabel(key)}</span><span>{items.reduce((s, l) => s + l.totalScore, 0)}pt</span></h3>
            <ul className="divide-y divide-hairline border-y border-hairline">
              {items.map((log) => (
                <li key={log.id} className="flex min-h-14 items-center gap-3 pl-4">
                  <span className="min-w-0 flex-1"><span className="block">{log.name}</span><span className="text-sm text-ink-muted">{timeLabel(log.consumedAt)}</span></span>
                  <span className="font-semibold">{log.totalScore}</span>
                  <button type="button" onClick={() => removeLog(log.id)} aria-label={`${log.name} 기록 삭제`} className="grid size-11 place-items-center text-ink-muted"><Trash2 size={20} strokeWidth={1.5} /></button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </div>
  );
}
