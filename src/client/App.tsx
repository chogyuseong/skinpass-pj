import { useCallback, useMemo, useRef, useState } from 'react';
import { analyzeCorrelation } from '../shared/engine/correlationEngine.ts';
import { toPayload, tryAnalyzeProduct } from '../shared/engine/productAnalysis.ts';
import type { PersonalTrigger } from '../shared/engine/skinLoadEngine.ts';
import type { Product } from '../shared/types/domain.ts';
import { AppShell } from './components/layout/AppShell.tsx';
import { DiningExplorer } from './components/dining/DiningExplorer.tsx';
import { SkinLogView } from './components/log/SkinLogView.tsx';
import { ProfileView } from './components/profile/ProfileView.tsx';
import { ResultDrawer, type Inspection } from './components/result/ResultDrawer.tsx';
import { ScannerView } from './components/scanner/ScannerView.tsx';
import { fetchProduct, localAlternatives, type ProductHit } from './lib/api.ts';
import { useSkinPassStore } from './store/useSkinPassStore.ts';

export function App() {
  const tab = useSkinPassStore((s) => s.tab);
  const logs = useSkinPassStore((s) => s.logs);
  const checkins = useSkinPassStore((s) => s.checkins);
  const addRecent = useSkinPassStore((s) => s.addRecent);
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [searching, setSearching] = useState(false);
  const trigger = useMemo<PersonalTrigger | null>(() => {
    const top = analyzeCorrelation(logs, checkins).topTrigger;
    return top && { axis: top.axis, message: top.message };
  }, [logs, checkins]);
  // 열려 있는 결과의 번호. 닫거나 다른 결과를 열면 바뀌어 늦게 온 응답이 화면을 바꾸지 못한다.
  const viewId = useRef(0);
  // 최신 정보를 기다리는 동안 남긴 기록. 정보가 바뀌면 기록의 점수도 고친다.
  const logged = useRef(new Map<number, string>());
  const inspect = useCallback((next: Inspection | null) => {
    viewId.current++;
    setInspection(next);
  }, []);
  const show = useCallback((hit: ProductHit, refresh: (() => Promise<ProductHit | null>) | null) => {
    const { product } = hit;
    const view = ({ product: p, alternatives }: ProductHit, freshness: Inspection['freshness']): Inspection =>
      ({ key: product.id, payload: toPayload(p), alternatives, sourceNote: p.sourceNote, freshness });
    addRecent(product.id);
    inspect(view(hit, refresh && 'checking'));
    if (!refresh) return;
    const id = viewId.current;
    void refresh().then((latest) => {
      const usable = latest && latest.product.updatedAt >= product.updatedAt ? latest : null;
      const changed = usable !== null && JSON.stringify(toPayload(usable.product)) !== JSON.stringify(toPayload(product));
      const loggedId = logged.current.get(id);
      logged.current.delete(id);
      if (usable && changed && loggedId) {
        const result = tryAnalyzeProduct(usable.product, useSkinPassStore.getState().profile);
        if (result) useSkinPassStore.getState().updateLog(loggedId, { axes: result.axes, totalScore: result.totalScore });
      }
      if (id === viewId.current) {
        setInspection(usable ? view(usable, changed ? 'updated' : 'same') : view(hit, 'saved'));
      } else if (usable && changed) {
        const { profile, showToast } = useSkinPassStore.getState();
        const blocked = (p: Product) => tryAnalyzeProduct(p, profile)?.grade === 'DAIRY_BLOCKED';
        if (blocked(usable.product) && !blocked(product)) showToast(`${product.name}: 최신 정보에서 유제품이 확인되었습니다`, undefined, true);
      }
    });
  }, [addRecent, inspect]);
  const showProduct = useCallback(
    (p: Product) => show({ product: p, alternatives: localAlternatives(p) }, () => fetchProduct(p.id)),
    [show],
  );
  return (
    <>
      <AppShell searching={searching} setSearching={setSearching} onProduct={showProduct}>
        {tab === 'scan' && <ScannerView paused={inspection !== null || searching} onProduct={showProduct} onBarcode={(found) => show(found.hit, found.refresh)} onInspect={inspect} onSearch={() => setSearching(true)} />}
        {tab === 'dining' && <DiningExplorer />}
        {tab === 'log' && <SkinLogView />}
        {tab === 'profile' && <ProfileView />}
      </AppShell>
      {inspection && (
        <ResultDrawer key={inspection.key} inspection={inspection} trigger={trigger} onClose={() => inspect(null)}
          onLogged={(logId) => logged.current.set(viewId.current, logId)} onProduct={showProduct} />
      )}
    </>
  );
}
