import { useQuery } from '@tanstack/react-query';
import { Coffee, NotebookPen, ScanLine, Search, User, X } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { BRAND } from '../../../shared/config/brand.ts';
import { FRANCHISE_MENUS, PRODUCTS } from '../../../shared/data/seedData.ts';
import { tryAnalyzeProduct } from '../../../shared/engine/productAnalysis.ts';
import { matchMenus, matchProducts } from '../../../shared/engine/search.ts';
import type { Product } from '../../../shared/types/domain.ts';
import { fetchMenus, searchProducts } from '../../lib/api.ts';
import { menuGrade, needsDairyCheck } from '../../lib/menu.ts';
import { useSkinPassStore, type TabKey } from '../../store/useSkinPassStore.ts';
import { ResultPill, ScorePill } from '../ui/ScorePill.tsx';
import { Sheet } from '../ui/Sheet.tsx';

const TABS = [
  { key: 'scan', label: '스캔', Icon: ScanLine },
  { key: 'dining', label: '카페·외식', Icon: Coffee },
  { key: 'log', label: '피부 로그', Icon: NotebookPen },
  { key: 'profile', label: '프로필', Icon: User },
] as const satisfies readonly { key: TabKey; label: string; Icon: unknown }[];

function Toast() {
  const toast = useSkinPassStore((s) => s.toast);
  const dismiss = useSkinPassStore((s) => s.dismissToast);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(dismiss, 5000);
    return () => clearTimeout(timer);
  }, [toast, dismiss]);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 mx-auto max-w-[480px] px-4">
      {toast && (
        <div className="pointer-events-auto flex items-center justify-between bg-ink pl-4 text-sm text-white">
          <span className="py-3">{toast.message}</span>
          {toast.undo && (
            <button type="button" className="min-h-11 px-4 font-semibold underline underline-offset-4" onClick={() => { toast.undo?.(); dismiss(); }}>
              되돌리기
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function QuickSearch({ onClose, onProduct }: { onClose: () => void; onProduct: (p: Product) => void }) {
  const [query, setQuery] = useState('');
  const profile = useSkinPassStore((s) => s.profile);
  const recent = useSkinPassStore((s) => s.recentProductIds);
  const setTab = useSkinPassStore((s) => s.setTab);
  const trimmed = query.trim();
  const local = useMemo(() => matchProducts(PRODUCTS, trimmed), [trimmed]);
  const { data: remote } = useQuery({ queryKey: ['products', trimmed], queryFn: () => searchProducts(trimmed), enabled: trimmed.length > 0 });
  const { data: allMenus = FRANCHISE_MENUS } = useQuery({ queryKey: ['menus'], queryFn: fetchMenus, placeholderData: FRANCHISE_MENUS });
  const products = trimmed
    ? (remote ?? local)
    : recent.flatMap((id) => PRODUCTS.find((p) => p.id === id) ?? []);
  const menus = trimmed ? matchMenus(allMenus, { q: trimmed, category: null, trapsOnly: false }) : [];
  const row = 'flex min-h-14 w-full items-center justify-between gap-3 border-b border-hairline px-4 py-2 text-left hover:bg-canvas';
  return (
    <Sheet label="상품과 메뉴 검색" top onClose={onClose}>
      <div className="sticky top-0 flex items-center gap-2 border-b border-hairline bg-surface px-4">
        <Search size={20} strokeWidth={1.5} className="text-ink-muted" aria-hidden="true" />
        <input autoFocus type="text" role="searchbox" enterKeyHint="search" autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="상품이나 메뉴 이름" aria-label="상품이나 메뉴 이름"
          className="h-14 min-w-0 flex-1 bg-transparent outline-none" />
        <button type="button" onClick={onClose} aria-label="검색 닫기" className="-mr-3 grid size-11 place-items-center"><X size={20} strokeWidth={1.5} /></button>
      </div>
      {!trimmed && products.length > 0 && <h2 className="px-4 pb-1 pt-4 text-sm text-ink-muted">최근 확인한 상품</h2>}
      {products.map((p) => {
        const r = tryAnalyzeProduct(p, profile);
        return (
          <button key={p.id} type="button" className={row} onClick={() => { onClose(); onProduct(p); }}>
            <span><span className="block">{p.name}</span><span className="text-sm text-ink-muted">{p.brand}</span></span>
            <ResultPill result={r} />
          </button>
        );
      })}
      {menus.map((m) => (
        <button key={m.id} type="button" className={row} onClick={() => { onClose(); setTab('dining', m.id); }}>
          <span><span className="block">{m.menuName}</span><span className="text-sm text-ink-muted">{m.brandName}</span></span>
          <ScorePill score={m.totalScore} grade={menuGrade(m, profile)} unverified={needsDairyCheck(m, profile)} />
        </button>
      ))}
      {products.length + menus.length === 0 && (
        <p className="px-4 py-8 text-ink-secondary">{trimmed ? '찾는 상품이 없습니다. 검색어를 줄이거나 바코드를 비춰 보세요.' : '이름 일부만 입력해도 찾을 수 있습니다.'}</p>
      )}
    </Sheet>
  );
}

export function AppShell({ children, searching, setSearching, onProduct }: {
  children: ReactNode;
  searching: boolean;
  setSearching: (open: boolean) => void;
  onProduct: (p: Product) => void;
}) {
  const tab = useSkinPassStore((s) => s.tab);
  const setTab = useSkinPassStore((s) => s.setTab);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (!document.querySelector('dialog[open]')) setSearching(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setSearching]);
  return (
    <div className="mx-auto flex h-dvh max-w-[480px] flex-col border-hairline bg-surface pt-[env(safe-area-inset-top)] sm:border-x">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-hairline pl-4">
        <h1 className="font-bold">{BRAND.nameKo}</h1>
        <button type="button" onClick={() => setSearching(true)} aria-keyshortcuts="Meta+K Control+K" className="flex h-12 items-center gap-2 px-4 text-sm text-ink-secondary">
          <Search size={20} strokeWidth={1.5} aria-hidden="true" />검색
        </button>
      </header>
      <main key={tab} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</main>
      <nav aria-label="주 메뉴" className="grid shrink-0 grid-cols-4 border-t border-hairline bg-surface pb-[env(safe-area-inset-bottom)]">
        {TABS.map(({ key, label, Icon }) => (
          <button key={key} type="button" onClick={() => setTab(key)} aria-current={tab === key ? 'page' : undefined}
            className={`flex h-14 flex-col items-center justify-center gap-0.5 border-t-2 text-xs ${tab === key ? 'border-ink font-semibold text-ink' : 'border-transparent text-ink-muted'}`}>
            <Icon size={20} strokeWidth={1.5} aria-hidden="true" />{label}
          </button>
        ))}
      </nav>
      <Toast />
      {searching && <QuickSearch onClose={() => setSearching(false)} onProduct={onProduct} />}
    </div>
  );
}
