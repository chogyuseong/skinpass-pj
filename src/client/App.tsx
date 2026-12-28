/**
 * 화면 전체를 연결한다. 어떤 탭을 보여줄지, 어떤 상품의 결과를 열지 정한다.
 *
 * 상품을 여는 흐름
 *   1. 내장 정보로 결과를 바로 보여준다(매장에서 0.5초 안에 보이기 위해서)
 *   2. 서버의 최신 정보를 받아 온다
 *   3. 내용이 다르면 열린 결과를 바꾼다. 이미 닫았는데 차단 대상으로 바뀌었다면 알림을 띄운다
 *   4. 그사이 식단에 기록했다면 기록의 점수도 고친다
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PRODUCTS } from '../shared/data/seedData.ts';
import { analyzeCorrelation } from '../shared/engine/correlationEngine.ts';
import { toPayload, tryAnalyzeProduct } from '../shared/engine/productAnalysis.ts';
import type { PersonalTrigger } from '../shared/engine/skinLoadEngine.ts';
import type { Product } from '../shared/types/domain.ts';
import { AppShell } from './components/layout/AppShell.tsx';
import { HomeView } from './components/home/HomeView.tsx';
import { WelcomeSheet } from './components/onboarding/WelcomeSheet.tsx';
import { DiningExplorer } from './components/dining/DiningExplorer.tsx';
import { SkinLogView } from './components/log/SkinLogView.tsx';
import { ProfileView } from './components/profile/ProfileView.tsx';
import { ResultDrawer, type Inspection } from './components/result/ResultDrawer.tsx';
import { ScannerView } from './components/scanner/ScannerView.tsx';
import { fetchProduct, localAlternatives, type ProductHit } from './lib/api.ts';
import { useSkinPassStore } from './store/useSkinPassStore.ts';
import { checkRequests } from './lib/requestWatch.ts';
import { syncReminder } from './lib/push.ts';

export function App() {
  const tab = useSkinPassStore((s) => s.tab);
  const logs = useSkinPassStore((s) => s.logs);
  const checkins = useSkinPassStore((s) => s.checkins);
  const addRecent = useSkinPassStore((s) => s.addRecent);
  // 시작 안내를 마치기 전에는 카메라 권한 창이 안내 뒤에서 뜨지 않게 스캔을 멈춘다.
  const onboarded = useSkinPassStore((s) => s.onboarded);
  // 등록 요청한 상품이 등록되었는지 하루 한 번 확인한다. 앱을 오래 켜 두는 경우를 위해 화면으로 돌아올 때도 묻는다.
  // 아침 체크인 알림을 눌러 열면 주소가 /#checkin이다(서비스 워커). 홈을 열고 주소를 되돌린다.
  // 2026-12-28부터 유제품 질문과 피부 체크인이 모두 홈에 있어 피부 로그 대신 홈을 연다.
  useEffect(() => {
    const open = () => {
      if (location.hash !== '#checkin') return;
      useSkinPassStore.getState().setTab('home');
      history.replaceState(null, '', location.pathname + location.search);
    };
    open();
    window.addEventListener('hashchange', open);
    // 알림 설정을 브라우저·서버와 맞춘다(lib/push.ts). 앱을 열 때 한 번이면 된다.
    void syncReminder();
    return () => window.removeEventListener('hashchange', open);
  }, []);
  useEffect(() => {
    const check = () => { if (!document.hidden) void checkRequests(); };
    check();
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, []);
  const [inspection, setInspection] = useState<Inspection | null>(null);
  // 시작 안내의 소개를 넘겼는지. 저장하지 않아서 다시 열면 소개부터 보인다.
  const [introSeen, setIntroSeen] = useState(false);
  const [searching, setSearching] = useState(false);
  // 검색에 입력한 바코드 숫자. 스캔 화면이 받아서 카메라로 읽은 것과 같은 길로 조회한다.
  const [typedCode, setTypedCode] = useState<string | null>(null);
  const setTab = useSkinPassStore((s) => s.setTab);
  // 72시간 분석에서 찾은 개인 트리거. 결과 화면의 경고에 쓴다.
  const trigger = useMemo<PersonalTrigger | null>(() => {
    const top = analyzeCorrelation(logs, checkins).topTrigger;
    return top && { axis: top.axis, message: top.message };
  }, [logs, checkins]);
  // 열려 있는 결과의 번호. 닫거나 다른 결과를 열면 바뀌어 늦게 온 응답이 화면을 바꾸지 못한다.
  const viewId = useRef(0);
  // 최신 정보를 기다리는 동안 남긴 기록. 정보가 바뀌면 기록의 점수도 고친다.
  const logged = useRef(new Map<number, string>());
  // 결과 화면을 열거나 닫는다. setInspection을 직접 쓰지 말고 이것을 써야 번호가 함께 바뀐다.
  const inspect = useCallback((next: Inspection | null) => {
    viewId.current++;
    setInspection(next);
  }, []);
  // 상품 하나를 열고, refresh가 있으면 최신 정보로 갱신한다.
  const show = useCallback((hit: ProductHit, refresh: (() => Promise<ProductHit | null>) | null, scannedCode: string | null = null) => {
    const { product } = hit;
    const view = ({ product: p, alternatives }: ProductHit, freshness: Inspection['freshness']): Inspection =>
      ({ key: product.id, payload: toPayload(p), alternatives, sourceNote: p.sourceNote, freshness, product: p, category: p.category, byBarcode: scannedCode !== null && p.barcode === scannedCode });
    addRecent(product.id);
    inspect(view(hit, refresh && 'checking'));
    if (!refresh) return;
    const id = viewId.current;
    void refresh().then((latest) => {
      // 지금 보여준 정보보다 오래된 응답은 쓰지 않는다.
      const usable = latest && latest.product.updatedAt >= product.updatedAt ? latest : null;
      // 점수나 우유 판정에 영향을 주는 내용이 달라졌을 때만 바뀌었다고 알린다.
      const facts = (p: Product) => JSON.stringify([toPayload(p), p.milkOnLabel, p.verifiedOn]);
      const changed = usable !== null && facts(usable.product) !== facts(product);
      const loggedId = logged.current.get(id);
      logged.current.delete(id);
      if (usable && changed && loggedId) {
        const result = tryAnalyzeProduct(usable.product, useSkinPassStore.getState().profile);
        if (result) useSkinPassStore.getState().updateLog(loggedId, { axes: result.axes, totalScore: result.totalScore });
      }
      // 아직 같은 결과를 보고 있으면 화면을 바꾸고, 닫았다면 새로 차단 대상이 됐을 때만 알린다.
      if (id === viewId.current) {
        setInspection(usable ? view(usable, changed ? 'updated' : 'same') : view(hit, 'saved'));
      } else if (usable && changed) {
        const { profile, showToast } = useSkinPassStore.getState();
        // 원재료가 비어 채점할 수 없는 상품도 우유 있음이 확인됐으면 차단으로 본다(목록의 ResultPill과 같은 기준).
        const blocked = (p: Product) => profile.strictDairyFree && (p.milkOnLabel === true || tryAnalyzeProduct(p, profile)?.grade === 'DAIRY_BLOCKED');
        if (blocked(usable.product) && !blocked(product)) showToast(`${product.name}: 최신 정보에서 유제품이 확인되었습니다`, undefined, true);
      }
    });
  }, [addRecent, inspect]);
  // 검색, 예시, 대체품에서 상품을 열 때 쓴다. 바코드는 ScannerView가 직접 show에 넘긴다.
  const showProduct = useCallback(
    (p: Product) => show({ product: p, alternatives: localAlternatives(p) }, () => fetchProduct(p.id)),
    [show],
  );
  // 소개의 예시 체험: 바나나맛 가공유 결과를 연다. 없으면 열지 않고 질문으로 넘어간다.
  const tryExample = () => {
    setIntroSeen(true);
    const example = PRODUCTS.find((p) => p.id === 'p-type-banana-milk');
    if (example) showProduct(example);
  };
  return (
    <>
      <AppShell searching={searching} setSearching={setSearching} onProduct={showProduct} onBarcode={(code) => { setTab('scan'); setTypedCode(code); }}>
        {tab === 'home' && <HomeView onProduct={showProduct} onSearch={() => setSearching(true)} />}
        {tab === 'scan' && <ScannerView paused={inspection !== null || searching || !onboarded} onProduct={showProduct} onBarcode={(found) => show(found.hit, found.refresh, found.code)} onInspect={inspect} onSearch={() => setSearching(true)} typedCode={typedCode} onTypedCodeHandled={() => setTypedCode(null)} />}
        {tab === 'dining' && <DiningExplorer />}
        {tab === 'log' && <SkinLogView />}
        {tab === 'profile' && <ProfileView />}
      </AppShell>
      {!onboarded && inspection === null && <WelcomeSheet intro={!introSeen} onTry={tryExample} onSkipIntro={() => setIntroSeen(true)} />}
      {inspection && (
        <ResultDrawer key={inspection.key} inspection={inspection} trigger={trigger} onClose={() => inspect(null)}
          onLogged={(logId) => logged.current.set(viewId.current, logId)} onProduct={showProduct} />
      )}
    </>
  );
}
