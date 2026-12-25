/**
 * 홈(대시보드). 처음 구성은 사용자가 만든 시안(skinpass.html, 2026-12-09)에서 왔고, 2026-12-25 "살아 움직이는 화면"에서 다시 짰다.
 * 위에서부터 날짜와 짧은 제목, 물방울과 상태 글자(누르면 피부 로그), (오늘 기록이 있으면) 항목별 막대, 아침 체크인,
 * 스캔 버튼과 검색, (설치 권유), 최근 확인한 상품(없으면 예시 상품). 기록이 없을 때 390×844 화면에서 스캔 버튼까지 스크롤 없이 보이게 한다.
 * - 물방울(ui/LoadDrop.tsx)이 원 그래프를 대신한다. 숫자 대신 한도에 대한 위치(lib/loadStatus.ts)를 글로 보인다. 숫자는 피부 로그에 있다.
 * - 항목별 막대는 오늘 기록이 있을 때만 보인다. 처음 연 사람에게 빈 막대 네 개를 보이지 않는다.
 * - 아침 체크인은 홈에서 한 번 눌러 끝낸다. 그래서 홈에는 피부 로그로 보내는 "체크인하기" 안내(log/CheckinReminder.tsx)를 두지 않는다.
 * 설치 권유는 식단 기록이 2번 이상 쌓이면 한 번 보인다. 닫거나 설치 창을 띄우면 다시 보이지 않고, 홈 화면 앱으로 열었으면 보이지 않는다(lib/install.ts).
 *
 * 시안에서 가져오지 않은 것(docs/작업기록.md "사용자 시안 반영"):
 * - 건강 효과를 단정하는 문구("트러블 원인 차단", "안심 구간", IGF-1 등). 12-05에 낮춘 문구 기준과 법률 검토 전이라서.
 * - 실제 브랜드에 붙인 지어낸 점수. 목록은 앱에 들어 있는 상품만 보여 주고 점수는 엔진이 계산한다.
 * - "AI 성분표 인식". 사진 판독은 쓰지 않기로 결정했다(docs/decisions/0001).
 * 확인할 테스트: tests/home.test.tsx, tests/loadDrop.test.tsx, tests/dayRollover.test.tsx
 */

import { ChevronRight, ScanLine, Search } from 'lucide-react';
import { useMemo, type CSSProperties } from 'react';
import { PRODUCTS } from '../../../shared/data/seedData.ts';
import { analyzeCorrelation } from '../../../shared/engine/correlationEngine.ts';
import { tryAnalyzeProduct } from '../../../shared/engine/productAnalysis.ts';
import { AXIS_KEYS, type Product } from '../../../shared/types/domain.ts';
import { AXIS_LABEL, dayKey } from '../../lib/format.ts';
import { todayLoad, useSkinPassStore } from '../../store/useSkinPassStore.ts';
import { keyDate, useToday } from '../../lib/useToday.ts';
import { useRecentProducts } from '../../lib/useRecentProducts.ts';
import { CheckinButtons } from '../log/CheckinButtons.tsx';
import { InstallHint } from '../onboarding/InstallHint.tsx';
import { SAMPLE_IDS } from '../scanner/ScannerView.tsx';
import { ListVerdictNote } from '../ui/ListVerdictNote.tsx';
import { LoadDrop } from '../ui/LoadDrop.tsx';
import { FoodIcon } from '../ui/FoodIcon.tsx';
import { foodArt } from '../../lib/foodKind.ts';
import { riseIn } from '../../lib/riseIn.ts';
import { ResultPill } from '../ui/ScorePill.tsx';

import { isStandalone } from '../../lib/install.ts';
import { loadStatus } from '../../lib/loadStatus.ts';

export { loadStatus };

/** 설치를 권하는 데 필요한 식단 기록 수. 쓸모를 느낀 뒤에 권하려고 처음 열 때가 아니라 기록이 쌓인 뒤로 미뤘다. */
export const INSTALL_HINT_AFTER_LOGS = 2;

function HomeInstallHint() {
  const enough = useSkinPassStore((s) => s.logs.length >= INSTALL_HINT_AFTER_LOGS);
  const dismissed = useSkinPassStore((s) => s.installHintDismissed);
  const dismiss = useSkinPassStore((s) => s.dismissInstallHint);
  if (!enough || dismissed || isStandalone()) return null;
  return <section aria-label="홈 화면 설치 안내" className="card overflow-hidden"><InstallHint onDismiss={dismiss} /></section>;
}

/** 날짜, 제목, 물방울과 상태 글자. 물방울이나 "피부 로그 보기"를 누르면 피부 로그로 간다. */
function TodayDrop({ todayKey }: { todayKey: string }) {
  const logs = useSkinPassStore((s) => s.logs);
  const budget = useSkinPassStore((s) => s.profile.dailyLoadBudget);
  const setTab = useSkinPassStore((s) => s.setTab);
  const load = todayLoad(logs, keyDate(todayKey));
  // 오늘 기록 수. 기록이 늘 때만 물방울이 방울을 떨어뜨린다(서버 정보로 점수만 고쳐진 때와 구분). 0pt 음식을 기록해도 안내 글이 바뀐다.
  const count = logs.filter((l) => dayKey(l.consumedAt) === todayKey).length;
  const status = loadStatus(load, budget);
  const date = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' }).format(keyDate(todayKey));
  return (
    <section aria-labelledby="load-title" className="flex flex-col items-center text-center">
      <p className="text-xs font-medium text-ink-muted">{date}</p>
      <h2 id="load-title" className="mt-0.5 text-lg font-bold">오늘의 피부 부하</h2>
      {/* 물방울을 눌러도 피부 로그로 간다(손가락이 먼저 가는 곳). 키보드와 화면 읽기는 아래 "피부 로그 보기" 버튼을 쓴다. */}
      <div className="mt-1 cursor-pointer" onClick={() => setTab('log')}>
        <LoadDrop load={load} budget={budget} dayKey={todayKey} count={count} />
      </div>
      {/* 상태 점은 제목줄 표시(AppShell의 LoadPill)와 같다. 물 색은 늘 같으므로, 한도를 넘었는지는 점의 색과 글로 구분한다. */}
      <p className="mt-1 inline-flex items-center gap-2 text-title font-bold tracking-[-0.02em]"><span className={`size-2.5 shrink-0 rounded-full ${status.dot}`} aria-hidden="true" />{status.label}</p>
      <p className="mt-0.5 text-sm text-ink-secondary">{count === 0 ? '먹은 것을 기록하면 물방울이 차오릅니다' : `하루 한도 ${budget}pt 기준`}</p>
      <button type="button" onClick={() => setTab('log')} className="inline-flex min-h-11 items-center gap-0.5 px-3 text-sm font-semibold text-brand underline-offset-4 hover:underline">
        피부 로그 보기<ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
      </button>
    </section>
  );
}

/**
 * 오늘 항목별 부하. 오늘 기록이 있을 때만 보인다. 막대는 위에서부터 80ms씩 늦게 차오른다(.fill-x). 차단 모드에서는 움직이지 않는다.
 * 막대는 brand(brand-tint 위 대비 약 11)라 옅은 바탕에서도 보인다(전의 drop-deep은 1.96). 막대 길이만으로 알리지 않도록 이름 옆에 "있음/없음"을 글로 적는다.
 * 숫자와 "많음/적음"은 적지 않는다. 배점에 출처가 없어 숫자를 보이지 않기로 했고, 한도에 대한 비율로 많고 적음을 나누면 새 기준을 만드는 셈이다.
 * 차단 모드의 유제품 0은 "없음" 대신 결과 창처럼 "찾지 못함"이라고 적는다. "없음"은 우유가 들어 있지 않다는 말로 읽힌다.
 */
export function axisPresence(value: number, axis: string, strict: boolean): string {
  if (value > 0) return '있음';
  return strict && axis === 'dairy' ? '찾지 못함' : '없음';
}

function TodayAxes({ todayKey }: { todayKey: string }) {
  const logs = useSkinPassStore((s) => s.logs);
  const budget = useSkinPassStore((s) => s.profile.dailyLoadBudget);
  const strict = useSkinPassStore((s) => s.profile.strictDairyFree);
  const today = logs.filter((l) => dayKey(l.consumedAt) === todayKey);
  if (today.length === 0) return null;
  const axes = AXIS_KEYS.map((axis) => [axis, today.reduce((sum, l) => sum + l.axes[axis], 0)] as const);
  return (
    <ul aria-label="오늘 항목별 부하" className="card grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-x-5 gap-y-3 px-5 py-4">
      {axes.map(([axis, value], i) => (
        <li key={axis}>
          <div className="mb-1.5 flex items-baseline justify-between gap-2 text-xs">
            <span className="font-medium text-ink-secondary">{AXIS_LABEL[axis]}</span>
            <span className={value > 0 ? 'font-semibold text-ink' : 'text-ink-muted'}>{axisPresence(value, axis, strict)}</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-brand-tint" aria-hidden="true">
            {value > 0 && <div className={`h-full rounded-full bg-brand ${strict ? '' : 'fill-x'}`} style={{ width: `${Math.min(100, (value / budget) * 100)}%`, '--d': `${i * 80}ms` } as CSSProperties} />}
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * 아침 체크인. 홈에서는 오늘만 넣는다(지난 날은 피부 로그에서). 켜 둔 채 자정이 지나면 새 오늘로 비워지고,
 * 눌러도 store의 checkIn이 그때의 오늘에 저장하므로 어제 체크인은 바뀌지 않는다(QA-01).
 */
function CheckinCard({ todayKey }: { todayKey: string }) {
  const logs = useSkinPassStore((s) => s.logs);
  const checkins = useSkinPassStore((s) => s.checkins);
  const checkIn = useSkinPassStore((s) => s.checkIn);
  const status = checkins.find((c) => dayKey(c.checkedAt) === todayKey)?.status;
  const remaining = useMemo(() => analyzeCorrelation(logs, checkins).remainingCheckins, [logs, checkins]);
  return (
    <section aria-labelledby="home-checkin-title" className="card p-4">
      <h2 id="home-checkin-title" className="mb-3 font-semibold">오늘 아침 피부는 어떤가요</h2>
      <CheckinButtons value={status} onPick={(s) => checkIn(s)} labelledBy="home-checkin-title" />
      <p role="status" className={status ? 'mt-3 text-sm text-ink-secondary' : 'sr-only'}>
        {status && <>체크인을 저장했습니다.{remaining > 0 && ` ${remaining}번 더 하면 분석을 시작합니다.`}</>}
      </p>
    </section>
  );
}

export function HomeView({ onProduct, onSearch }: { onProduct: (p: Product) => void; onSearch: () => void }) {
  const profile = useSkinPassStore((s) => s.profile);
  const setTab = useSkinPassStore((s) => s.setTab);
  // 켜 둔 채 날짜가 바뀌면 날짜, 물방울, 체크인을 새 오늘로 다시 그린다(QA-01, lib/useToday.ts).
  const todayKey = useToday();
  // 서버에만 있는 상품도 최근 목록에 넣는다(QA-02, lib/useRecentProducts.ts).
  // 최근 상품이 있으면 불러오는 중이거나 못 불러왔어도 예시 상품으로 바꾸지 않는다. 제목이 "예시"로 바뀌면 기록이 사라진 것처럼 읽힌다.
  const recent = useRecentProducts();
  const list = recent.hasRecent ? recent.products : SAMPLE_IDS.flatMap((id) => PRODUCTS.find((p) => p.id === id) ?? []);
  return (
    <div className="space-y-4 px-5 pb-6 pt-3">
      <TodayDrop todayKey={todayKey} />
      <TodayAxes todayKey={todayKey} />
      <CheckinCard todayKey={todayKey} />
      {/* 전에는 "먹기 전에 바코드를 비춰 보세요" 제목이 있는 큰 카드였다. 물방울과 체크인까지 한 화면에 들도록 버튼과 보조 글자로 줄였다(2026-12-25). */}
      <div className="space-y-2">
        <button type="button" onClick={() => setTab('scan')} className="btn-primary h-14 w-full text-base shadow-[var(--shadow-card)]">
          <ScanLine size={20} strokeWidth={2} aria-hidden="true" />바코드 스캔하기
        </button>
        <button type="button" onClick={onSearch} className="card flex h-12 w-full items-center gap-3 px-4 text-left text-sm text-ink-muted">
          <Search size={18} strokeWidth={2} aria-hidden="true" />상품·메뉴 이름 또는 바코드 숫자로 찾기
        </button>
        {/* 첫 화면에서 미리 알린다(2026-12-21 소비자 관점 검토). 찾는 상품이 없어도 앱이 고장 난 것으로 읽히지 않게 하기 위해서다. */}
        <p className="text-center text-xs text-ink-muted">베타라 등록된 상품이 아직 적습니다</p>
      </div>
      <HomeInstallHint />
      <section aria-labelledby="list-title" className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 id="list-title" className="text-sm font-bold">{recent.hasRecent ? '최근 확인한 상품' : '예시 상품으로 체험하기'}</h2>
          <span className="text-xs text-ink-muted">{list.length}개</span>
        </div>
        <ListVerdictNote className="rounded-[var(--radius-control)] border border-hairline" />
        {recent.loading > 0 && list.length === 0 && <p role="status" className="px-1 text-sm text-ink-secondary">최근 확인한 상품을 불러오는 중입니다.</p>}
        {recent.failed > 0 && (
          <div role="status" className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] border border-hairline bg-surface pl-3 text-sm text-ink-secondary">
            <span className="py-3">서버에서 상품 {recent.failed}개를 불러오지 못했습니다.</span>
            <button type="button" onClick={recent.retry} className="min-h-11 shrink-0 px-3 font-semibold underline underline-offset-4">다시 시도</button>
          </div>
        )}
        <ul className="space-y-2">
          {list.map((p, i) => (
            <li key={p.id} {...riseIn(i, profile.strictDairyFree)}>
              <button type="button" onClick={() => onProduct(p)} className="card flex min-h-16 w-full flex-wrap items-center gap-x-3 gap-y-1 py-2.5 pl-3 pr-4 text-left">
                <FoodIcon {...foodArt(p)} size={44} />
                {/* 글자를 키우면 이름 칸이 5rem보다 좁아지기 전에 판정이 아랫줄로 내려간다(카페·외식 줄과 같은 규칙). */}
                <span className="min-w-[min(100%,5rem)] flex-1">
                  <span className="block text-xs text-ink-muted">{p.brand}</span>
                  <span className="block font-semibold">{p.name}</span>
                </span>
                <span className="ml-auto flex shrink-0 items-center gap-1">
                  <ResultPill result={tryAnalyzeProduct(p, profile)} product={p} profile={profile} />
                  <ChevronRight size={18} strokeWidth={1.75} className="text-ink-muted" aria-hidden="true" />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
