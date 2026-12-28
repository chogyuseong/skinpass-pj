/**
 * 홈(대시보드). 처음 구성은 사용자가 만든 시안(skinpass.html, 2026-12-09)에서 왔고, 2026-12-25 "살아 움직이는 화면"에서 다시 짰다.
 * 2026-12-28부터 홈의 중심은 "유제품 쉬기 8주"다(docs/superpowers/specs/2026-12-28-dairy-break-design.md). 위에서부터
 *   쉬는 중: 물방울과 "유제품 쉬기 · 3주차", "18일째" → 어제 유제품을 먹었는지 → 아침 피부 체크인 → 이번 주 요약 → "우유 없이 고르는 법"과 "상품 스캔", 검색
 *            → (설치 권유) → 최근 확인한 상품(없으면 예시 상품)
 *   쉬기 전: (일반 모드만) 쉬기 카드 → 아침 체크인 → 두 버튼과 검색 → … 차단 모드에서는 쉬기를 권하지 않는다.
 * - 쉬는 중 390×844 화면에서 유제품 질문과 피부 체크인 버튼이 스크롤 없이 함께 보이게 한다. 그래서 물방울은 104px로 작게, 제목은 옆에 둔다.
 * - 오늘 피부 부하의 물방울과 항목 막대는 피부 로그 맨 위로 옮겼다(log/TodayLoad.tsx).
 * - 아침 체크인은 홈에서 한 번 눌러 끝낸다. 그래서 홈에는 "체크인하기" 안내(log/CheckinReminder.tsx)를 두지 않는다.
 * 설치 권유는 식단 기록과 유제품 답을 합쳐 2번 이상이면 한 번 보인다(식단 기록이 선택이 되었기 때문). 닫거나 설치 창을 띄우면 다시 보이지 않고,
 * 홈 화면 앱으로 열었으면 보이지 않는다(lib/install.ts).
 *
 * 시안에서 가져오지 않은 것(docs/작업기록.md "사용자 시안 반영"):
 * - 건강 효과를 단정하는 문구("트러블 원인 차단", "안심 구간", IGF-1 등). 12-05에 낮춘 문구 기준과 법률 검토 전이라서.
 * - 실제 브랜드에 붙인 지어낸 점수. 목록은 앱에 들어 있는 상품만 보여 주고 점수는 엔진이 계산한다.
 * - "AI 성분표 인식". 사진 판독은 쓰지 않기로 결정했다(docs/decisions/0001).
 * 확인할 테스트: tests/breakHome.test.tsx, tests/home.test.tsx, tests/dayRollover.test.tsx
 */

import { ChevronRight, Coffee, ScanLine, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { PRODUCTS } from '../../../shared/data/seedData.ts';
import { analyzeCorrelation } from '../../../shared/engine/correlationEngine.ts';
import { tryAnalyzeProduct } from '../../../shared/engine/productAnalysis.ts';
import type { Product } from '../../../shared/types/domain.ts';
import { dayKey } from '../../lib/format.ts';
import { useSkinPassStore } from '../../store/useSkinPassStore.ts';
import { useToday } from '../../lib/useToday.ts';
import { useRecentProducts } from '../../lib/useRecentProducts.ts';
import { BreakHeader, BreakIntro, DairyQuestion, WeekLine } from '../break/BreakCard.tsx';
import { StartBreakSheet } from '../break/StartBreakSheet.tsx';
import { CheckinButtons } from '../log/CheckinButtons.tsx';
import { InstallHint } from '../onboarding/InstallHint.tsx';
import { SAMPLE_IDS } from '../scanner/ScannerView.tsx';
import { ListVerdictNote } from '../ui/ListVerdictNote.tsx';
import { FoodIcon } from '../ui/FoodIcon.tsx';
import { foodArt } from '../../lib/foodKind.ts';
import { riseIn } from '../../lib/riseIn.ts';
import { ResultPill } from '../ui/ScorePill.tsx';

import { isStandalone } from '../../lib/install.ts';
import { loadStatus } from '../../lib/loadStatus.ts';

export { loadStatus };

/** 설치를 권하는 데 필요한 기록 수(식단 기록과 유제품 답을 합쳐서). 쓸모를 느낀 뒤에 권하려고 처음 열 때가 아니라 기록이 쌓인 뒤로 미뤘다. */
export const INSTALL_HINT_AFTER_LOGS = 2;

function HomeInstallHint() {
  const enough = useSkinPassStore((s) => s.logs.length + s.dairyDays.length >= INSTALL_HINT_AFTER_LOGS);
  const dismissed = useSkinPassStore((s) => s.installHintDismissed);
  const dismiss = useSkinPassStore((s) => s.dismissInstallHint);
  if (!enough || dismissed || isStandalone()) return null;
  return <section aria-label="홈 화면 설치 안내" className="card overflow-hidden"><InstallHint onDismiss={dismiss} /></section>;
}

/**
 * 아침 체크인. 홈에서는 오늘만 넣는다(지난 날은 피부 로그에서). 켜 둔 채 자정이 지나면 새 오늘로 비워지고,
 * 눌러도 store의 checkIn이 그때의 오늘에 저장하므로 어제 체크인은 바뀌지 않는다(QA-01).
 */
function CheckinCard({ todayKey }: { todayKey: string }) {
  const logs = useSkinPassStore((s) => s.logs);
  // 유제품 쉬기 중에는 분석까지 남은 횟수를 붙이지 않는다. 8주와 다른 숫자가 나와 헷갈린다(2026-12-28 검토).
  const resting = useSkinPassStore((s) => s.dairyBreak !== null);
  const checkins = useSkinPassStore((s) => s.checkins);
  const checkIn = useSkinPassStore((s) => s.checkIn);
  const status = checkins.find((c) => dayKey(c.checkedAt) === todayKey)?.status;
  const remaining = useMemo(() => analyzeCorrelation(logs, checkins).remainingCheckins, [logs, checkins]);
  return (
    <section aria-labelledby="home-checkin-title" className="card p-4">
      <h2 id="home-checkin-title" className="mb-3 font-semibold">오늘 아침 피부는 어떤가요</h2>
      <CheckinButtons value={status} onPick={(s) => checkIn(s)} labelledBy="home-checkin-title" />
      <p role="status" className={status ? 'mt-3 text-sm text-ink-secondary' : 'sr-only'}>
        {status && <>체크인을 저장했습니다.{!resting && remaining > 0 && ` ${remaining}번 더 하면 분석을 시작합니다.`}</>}
      </p>
    </section>
  );
}

export function HomeView({ onProduct, onSearch }: { onProduct: (p: Product) => void; onSearch: () => void }) {
  const profile = useSkinPassStore((s) => s.profile);
  const setTab = useSkinPassStore((s) => s.setTab);
  const dairyBreak = useSkinPassStore((s) => s.dairyBreak);
  const [starting, setStarting] = useState(false);
  // 켜 둔 채 날짜가 바뀌면 며칠째, 유제품 질문, 체크인을 새 오늘로 다시 그린다(QA-01, lib/useToday.ts).
  const todayKey = useToday();
  // 서버에만 있는 상품도 최근 목록에 넣는다(QA-02, lib/useRecentProducts.ts).
  // 최근 상품이 있으면 불러오는 중이거나 못 불러왔어도 예시 상품으로 바꾸지 않는다. 제목이 "예시"로 바뀌면 기록이 사라진 것처럼 읽힌다.
  const recent = useRecentProducts();
  const list = recent.hasRecent ? recent.products : SAMPLE_IDS.flatMap((id) => PRODUCTS.find((p) => p.id === id) ?? []);
  return (
    <div className="space-y-4 px-5 pb-6 pt-3">
      {/* 쉬는 중에 유제품 완전 차단을 켜도 진행 화면은 그대로다. 쉬기 전의 카드는 일반 모드에만 보인다. */}
      {dairyBreak ? <BreakHeader b={dairyBreak} todayKey={todayKey} onRestart={() => setStarting(true)} /> : !profile.strictDairyFree && <BreakIntro onStart={() => setStarting(true)} />}
      {dairyBreak && <DairyQuestion b={dairyBreak} todayKey={todayKey} />}
      <CheckinCard todayKey={todayKey} />
      {dairyBreak && <WeekLine b={dairyBreak} todayKey={todayKey} />}
      {/* 2026-12-28: 스캔 버튼 하나였던 자리에 우유 없이 고르는 법(카페·외식)을 나란히 둔다. 글자를 키우면 위아래로 쌓인다. */}
      <div className="space-y-2">
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-2">
          <button type="button" onClick={() => setTab('dining')} className="btn-secondary min-h-12 px-3 text-sm">
            <Coffee size={18} strokeWidth={2} aria-hidden="true" />우유 없이 고르는 법
          </button>
          <button type="button" onClick={() => setTab('scan')} className="btn-secondary min-h-12 px-3 text-sm">
            <ScanLine size={18} strokeWidth={2} aria-hidden="true" />상품 스캔
          </button>
        </div>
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
      {starting && <StartBreakSheet onClose={() => setStarting(false)} />}
    </div>
  );
}
