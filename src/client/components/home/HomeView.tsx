/**
 * 홈(대시보드). 사용자가 만든 시안(skinpass.html, 2026-12-09)의 구성을 따른다.
 * 위에서부터 날짜와 오늘 상태, 오늘의 피부 부하(원 그래프와 항목별 막대), 스캔 카드, 검색, (설치 권유), 최근 확인한 상품(없으면 예시 상품).
 * 설치 권유는 식단 기록이 2번 이상 쌓이면 한 번 보인다. 닫거나 설치 창을 띄우면 다시 보이지 않고, 홈 화면 앱으로 열었으면 보이지 않는다(lib/install.ts).
 *
 * 시안에서 가져오지 않은 것(docs/작업기록.md "사용자 시안 반영"):
 * - 건강 효과를 단정하는 문구("트러블 원인 차단", "안심 구간", IGF-1 등). 12-05에 낮춘 문구 기준과 법률 검토 전이라서.
 * - 실제 브랜드에 붙인 지어낸 점수. 목록은 앱에 들어 있는 상품만 보여 주고 점수는 엔진이 계산한다.
 * - "AI 성분표 인식". 사진 판독은 쓰지 않기로 결정했다(docs/decisions/0001).
 * 확인할 테스트: tests/home.test.tsx
 */

import { ChevronRight, ScanLine, Search } from 'lucide-react';
import { PRODUCTS } from '../../../shared/data/seedData.ts';
import { tryAnalyzeProduct } from '../../../shared/engine/productAnalysis.ts';
import { AXIS_KEYS, type Product } from '../../../shared/types/domain.ts';
import { AXIS_LABEL, dayKey } from '../../lib/format.ts';
import { todayLoad, useSkinPassStore } from '../../store/useSkinPassStore.ts';
import { keyDate, useToday } from '../../lib/useToday.ts';
import { useRecentProducts } from '../../lib/useRecentProducts.ts';
import { CheckinReminder } from '../log/CheckinReminder.tsx';
import { InstallHint } from '../onboarding/InstallHint.tsx';
import { SAMPLE_IDS } from '../scanner/ScannerView.tsx';
import { ListVerdictNote } from '../ui/ListVerdictNote.tsx';
import { ResultPill } from '../ui/ScorePill.tsx';

import { isStandalone } from '../../lib/install.ts';
import { loadStatus } from '../../lib/loadStatus.ts';

export { loadStatus };

const RING = 2 * Math.PI * 36;

/** 설치를 권하는 데 필요한 식단 기록 수. 쓸모를 느낀 뒤에 권하려고 처음 열 때가 아니라 기록이 쌓인 뒤로 미뤘다. */
export const INSTALL_HINT_AFTER_LOGS = 2;

function HomeInstallHint() {
  const enough = useSkinPassStore((s) => s.logs.length >= INSTALL_HINT_AFTER_LOGS);
  const dismissed = useSkinPassStore((s) => s.installHintDismissed);
  const dismiss = useSkinPassStore((s) => s.dismissInstallHint);
  if (!enough || dismissed || isStandalone()) return null;
  return <section aria-label="홈 화면 설치 안내" className="card overflow-hidden"><InstallHint onDismiss={dismiss} /></section>;
}

function LoadCard() {
  const logs = useSkinPassStore((s) => s.logs);
  const budget = useSkinPassStore((s) => s.profile.dailyLoadBudget);
  const setTab = useSkinPassStore((s) => s.setTab);
  // 켜 둔 채 날짜가 바뀌면 새 오늘로 센다(QA-01, lib/useToday.ts).
  const todayKey = useToday();
  const load = todayLoad(logs, keyDate(todayKey));
  const status = loadStatus(load, budget);
  const today = logs.filter((l) => dayKey(l.consumedAt) === todayKey);
  const axes = AXIS_KEYS.map((axis) => [axis, today.reduce((sum, l) => sum + l.axes[axis], 0)] as const);
  return (
    <section aria-labelledby="load-title" className="card p-5">
      {/* 막대 쪽이 11rem보다 좁아지면(글자를 키운 화면) 원 그래프 아래로 내려간다. */}
      <div className="flex flex-wrap items-center gap-5">
        <div className="relative size-[5.25rem] shrink-0" role="img" aria-label={`오늘 피부 부하 ${status.label}`}>
          <svg viewBox="0 0 88 88" className="size-full -rotate-90" aria-hidden="true">
            <circle cx="44" cy="44" r="36" fill="none" stroke="var(--color-brand-tint)" strokeWidth="7" />
            {load > 0 && <circle cx="44" cy="44" r="36" fill="none" stroke={status.stroke} strokeWidth="7" strokeLinecap="round"
              strokeDasharray={RING} strokeDashoffset={RING * (1 - Math.min(1, load / budget))} />}
          </svg>
          <span className="absolute inset-0 flex flex-col items-center justify-center" aria-hidden="true">
            {/* 숫자 대신 한도에 대한 위치를 보인다(lib/loadStatus.ts). 숫자는 피부 로그에 있다. */}
            <span className="text-lg font-bold leading-none">{status.short}</span>
            <span className="mt-1 text-2xs font-medium text-ink-muted">오늘 한도</span>
          </span>
        </div>
        <div className="min-w-[min(11rem,100%)] flex-1 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-x-2">
            <h2 id="load-title" className="text-sm font-semibold">오늘의 피부 부하</h2>
            <button type="button" onClick={() => setTab('log')} className="-my-2 -mr-2 inline-flex min-h-11 items-center gap-0.5 px-2 text-xs font-medium text-ink-muted">
              피부 로그<ChevronRight size={14} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
          {axes.map(([axis, value]) => (
            <div key={axis}>
              <div className="mb-1 text-xs font-medium text-ink-secondary">{AXIS_LABEL[axis]}</div>
              <div className="h-1.5 overflow-hidden rounded-full bg-brand-tint" aria-hidden="true">
                <div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, (value / budget) * 100)}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function HomeView({ onProduct, onSearch }: { onProduct: (p: Product) => void; onSearch: () => void }) {
  const profile = useSkinPassStore((s) => s.profile);
  const logs = useSkinPassStore((s) => s.logs);
  const setTab = useSkinPassStore((s) => s.setTab);
  // 켜 둔 채 날짜가 바뀌면 날짜와 오늘 상태를 새 오늘로 다시 그린다(QA-01).
  const today = keyDate(useToday());
  const status = loadStatus(todayLoad(logs, today), profile.dailyLoadBudget);
  // 서버에만 있는 상품도 최근 목록에 넣는다(QA-02, lib/useRecentProducts.ts).
  // 최근 상품이 있으면 불러오는 중이거나 못 불러왔어도 예시 상품으로 바꾸지 않는다. 제목이 "예시"로 바뀌면 기록이 사라진 것처럼 읽힌다.
  const recent = useRecentProducts();
  const list = recent.hasRecent ? recent.products : SAMPLE_IDS.flatMap((id) => PRODUCTS.find((p) => p.id === id) ?? []);
  const date = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' }).format(today);
  return (
    <div className="space-y-5 px-5 pb-6 pt-5">
      <CheckinReminder />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-ink-muted">{date}</p>
          <h2 className="mt-1 text-title font-bold tracking-[-0.02em]">오늘 피부는 어떤가요?</h2>
        </div>
        <span className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold ${status.chip}`}>{status.label}</span>
      </div>
      <LoadCard />
      <section aria-labelledby="scan-title" className="rounded-[var(--radius-card)] bg-brand p-5 text-white shadow-[var(--shadow-card)]">
        <div className="flex items-center justify-between gap-4">
          {/* 제목 위에 있던 "바코드 인식" 작은 표시는 제목과 같은 말을 되풀이해 뺐다(2026-12-17). 제목 하나만 둔다. */}
          <div className="min-w-0">
            <h2 id="scan-title" className="text-lg font-bold leading-snug">먹기 전에<br />바코드를 비춰 보세요</h2>
            <p className="mt-1.5 text-sm text-white/80">베타라 등록된 상품이 아직 적습니다</p>
          </div>
          <span className="grid size-16 shrink-0 place-items-center rounded-xl border border-white/15 bg-white/10" aria-hidden="true">
            <ScanLine size={34} strokeWidth={1.75} />
          </span>
        </div>
        <button type="button" onClick={() => setTab('scan')} className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-[var(--radius-control)] bg-white text-sm font-semibold text-brand active:scale-[0.98]">
          <ScanLine size={18} strokeWidth={2} aria-hidden="true" />바코드 스캔하기
        </button>
      </section>
      <button type="button" onClick={onSearch} className="card flex h-12 w-full items-center gap-3 px-4 text-left text-sm text-ink-muted">
        <Search size={18} strokeWidth={2} aria-hidden="true" />상품·메뉴 이름 또는 바코드 숫자로 찾기
      </button>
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
          {list.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => onProduct(p)} className="card flex min-h-16 w-full items-center justify-between gap-3 px-4 py-3 text-left">
                <span className="min-w-0">
                  <span className="block text-xs text-ink-muted">{p.brand}</span>
                  <span className="block font-semibold">{p.name}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1">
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
