/**
 * 피부 로그 맨 위의 오늘 피부 부하: 날짜와 제목, 물방울과 상태 글자, (오늘 기록이 있으면) 항목별 막대.
 * 2026-12-25부터 홈 위쪽에 있었고, 2026-12-28에 홈이 유제품 쉬기 8주를 보이게 되면서 여기로 옮겼다(전의 HomeView의 TodayDrop, TodayAxes).
 * - 물방울(ui/LoadDrop.tsx)이 원 그래프를 대신한다. 숫자 대신 한도에 대한 위치(lib/loadStatus.ts)를 글로 보인다.
 * - 항목별 막대는 오늘 기록이 있을 때만 보인다. 처음 연 사람에게 빈 막대 네 개를 보이지 않는다.
 * - 음식 사진으로 기록한 음식이 있으면 그 칼로리 합계를 범위로 한 줄 보인다(2026-12-28 음식 사진). 목표나 초과는 말하지 않는다.
 * - 켜 둔 채 날짜가 바뀌면 부르는 쪽이 넘긴 todayKey(lib/useToday.ts)로 새 오늘을 그린다(QA-01).
 * 확인할 테스트: tests/home.test.tsx(오늘 부하), tests/loadDrop.test.tsx, tests/dayRollover.test.tsx
 */

import type { CSSProperties } from 'react';
import { AXIS_KEYS } from '../../../shared/types/domain.ts';
import { AXIS_LABEL, dayKey } from '../../lib/format.ts';
import { loadStatus, recordedOf } from '../../lib/loadStatus.ts';
import { keyDate } from '../../lib/useToday.ts';
import { rangeText } from '../../lib/ranges.ts';
import { todayKcal, todayLoad, useSkinPassStore } from '../../store/useSkinPassStore.ts';
import { LoadDrop } from '../ui/LoadDrop.tsx';

/** 날짜, 제목, 물방울과 상태 글자. */
function TodayDrop({ todayKey }: { todayKey: string }) {
  const logs = useSkinPassStore((s) => s.logs);
  const budget = useSkinPassStore((s) => s.profile.dailyLoadBudget);
  const load = todayLoad(logs, keyDate(todayKey));
  // 오늘 기록 수. 기록이 늘 때만 물방울이 방울을 떨어뜨린다(서버 정보로 점수만 고쳐진 때와 구분). 0pt 음식을 기록해도 안내 글이 바뀐다.
  const today = logs.filter((l) => dayKey(l.consumedAt) === todayKey);
  const count = today.length;
  // "잘 모르겠음"으로 남긴 기록은 합계에 없다. 그것뿐이면 "여유"라고 하지 않고, 섞여 있으면 몇 개가 빠졌는지 적는다(QA-25, 2027-01-01).
  const unknown = today.filter((l) => l.unknown).length;
  const recorded = recordedOf(today);
  const status = loadStatus(load, budget, recorded);
  // 칼로리는 사진으로 기록한 음식에만 있다(바코드·메뉴·직접 기록에는 없다). 그래서 몇 개의 합인지 함께 적는다.
  const kcal = todayKcal(logs, keyDate(todayKey));
  const date = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' }).format(keyDate(todayKey));
  return (
    <section aria-labelledby="load-title" className="flex flex-col items-center text-center">
      <p className="text-xs font-medium text-ink-muted">{date}</p>
      <h2 id="load-title" className="mt-0.5 text-lg font-bold">오늘의 피부 부하</h2>
      <div className="mt-1"><LoadDrop load={load} budget={budget} dayKey={todayKey} count={count} {...(recorded === 'unknown' ? { label: `오늘 피부 부하 ${status.label}` } : {})} /></div>
      {/* 상태 점은 제목줄 표시(AppShell의 LoadPill)와 같다. 물 색은 늘 같으므로, 한도를 넘었는지는 점의 색과 글로 구분한다. */}
      <p className="mt-1 inline-flex items-center gap-2 text-title font-bold tracking-[-0.02em]"><span className={`size-2.5 shrink-0 rounded-full ${status.dot}`} aria-hidden="true" />{status.label}</p>
      <p className="mt-0.5 text-sm text-ink-secondary">{count === 0 ? '먹은 것을 기록하면 물방울이 차오릅니다' : `하루 한도 ${budget}pt 기준`}</p>
      {unknown > 0 && <p className="mt-1 text-sm text-ink-secondary">점수를 모르는 기록 {unknown}개는 넣지 않았습니다</p>}
      {kcal.total && <p className="mt-1 text-sm text-ink-secondary">사진으로 기록한 음식 {kcal.count}개 · {rangeText(kcal.total, 'kcal')}</p>}
    </section>
  );
}

/**
 * 오늘 항목별 부하. 막대는 위에서부터 80ms씩 늦게 차오른다(.fill-x). 차단 모드에서는 움직이지 않는다.
 * 막대 길이만으로 알리지 않도록 이름 옆에 글로 적는다. 숫자와 "많음/적음"은 적지 않는다(배점에 출처가 없다).
 * 0점을 "없음"이라고 적지 않는다(2026-12-31). 당류 4g인 다크초콜릿도 0점이고, 기록에는 점수만 있어 들어 있었는지 알 수 없다.
 * 2027-01-01(QA-18)부터 네 항목 모두 "찾지 못함"이다. 전에는 유제품 말고는 "많지 않음"이었는데, 대두유가 첫 원재료인 마요네즈도
 * 기름·지방 0점이라 "많지 않음"으로 단정하게 되었다.
 */
export function axisPresence(value: number): string {
  return value > 0 ? '있음' : '찾지 못함';
}

function TodayAxes({ todayKey }: { todayKey: string }) {
  const logs = useSkinPassStore((s) => s.logs);
  const budget = useSkinPassStore((s) => s.profile.dailyLoadBudget);
  const strict = useSkinPassStore((s) => s.profile.strictDairyFree);
  // 점수를 모르는 기록만 있으면 네 항목이 모두 "찾지 못함"으로 보여 막대를 그리지 않는다.
  const today = logs.filter((l) => dayKey(l.consumedAt) === todayKey && !l.unknown);
  if (today.length === 0) return null;
  const axes = AXIS_KEYS.map((axis) => [axis, today.reduce((sum, l) => sum + l.axes[axis], 0)] as const);
  return (
    <ul aria-label="오늘 항목별 부하" className="card grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-x-5 gap-y-3 px-5 py-4">
      {axes.map(([axis, value], i) => (
        <li key={axis}>
          <div className="mb-1.5 flex items-baseline justify-between gap-2 text-xs">
            <span className="font-medium text-ink-secondary">{AXIS_LABEL[axis]}</span>
            <span className={value > 0 ? 'font-semibold text-ink' : 'text-ink-muted'}>{axisPresence(value)}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-brand-tint" aria-hidden="true">
            {value > 0 && <div className={`h-full rounded-full bg-brand ${strict ? '' : 'fill-x'}`} style={{ width: `${Math.min(100, (value / budget) * 100)}%`, '--d': `${i * 80}ms` } as CSSProperties} />}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function TodayLoad({ todayKey }: { todayKey: string }) {
  return (
    <div className="space-y-4">
      <TodayDrop todayKey={todayKey} />
      <TodayAxes todayKey={todayKey} />
    </div>
  );
}
