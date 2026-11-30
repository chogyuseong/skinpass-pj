import { useCallback, useMemo, useState } from 'react';
import { analyzeCorrelation } from '../shared/engine/correlationEngine.ts';
import { toPayload } from '../shared/engine/productAnalysis.ts';
import type { PersonalTrigger } from '../shared/engine/skinLoadEngine.ts';
import type { Product } from '../shared/types/domain.ts';
import { AppShell } from './components/layout/AppShell.tsx';
import { DiningExplorer } from './components/dining/DiningExplorer.tsx';
import { SkinLogView } from './components/log/SkinLogView.tsx';
import { ProfileView } from './components/profile/ProfileView.tsx';
import { ResultDrawer, type Inspection } from './components/result/ResultDrawer.tsx';
import { ScannerView } from './components/scanner/ScannerView.tsx';
import { localAlternatives } from './lib/api.ts';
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
  const showProduct = useCallback((p: Product, alternatives: Product[] = localAlternatives(p)) => {
    addRecent(p.id);
    setInspection({ key: p.id, payload: toPayload(p), alternatives, sourceNote: p.sourceNote });
  }, [addRecent]);
  return (
    <>
      <AppShell searching={searching} setSearching={setSearching} onProduct={showProduct}>
        {tab === 'scan' && <ScannerView paused={inspection !== null || searching} onProduct={showProduct} onInspect={setInspection} />}
        {tab === 'dining' && <DiningExplorer />}
        {tab === 'log' && <SkinLogView />}
        {tab === 'profile' && <ProfileView />}
      </AppShell>
      {inspection && (
        <ResultDrawer key={inspection.key} inspection={inspection} trigger={trigger} onClose={() => setInspection(null)} onProduct={showProduct} />
      )}
    </>
  );
}
