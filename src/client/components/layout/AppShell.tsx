/**
 * 앱의 틀: 위쪽 제목과 검색, 본문, 아래쪽 탭 4개, 알림. 탭을 추가하려면 TABS와 App.tsx를 함께 고친다.
 */

import { useQuery } from '@tanstack/react-query';
import { Coffee, NotebookPen, ScanLine, Search, User, X } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { BRAND } from '../../../shared/config/brand.ts';
import { FRANCHISE_MENUS, PRODUCTS } from '../../../shared/data/seedData.ts';
import { isEan, normalizeBarcode } from '../../../shared/engine/barcode.ts';
import { tryAnalyzeProduct } from '../../../shared/engine/productAnalysis.ts';
import { isInitials, matchByAlias, matchMenus, matchMenusByInitials, matchProducts, matchProductsByInitials } from '../../../shared/engine/search.ts';
import type { Product } from '../../../shared/types/domain.ts';
import { fetchMenus, searchProducts } from '../../lib/api.ts';
import { menuGrade, needsDairyCheck } from '../../lib/menu.ts';
import { track } from '../../lib/usage.ts';
import { useSkinPassStore, type TabKey } from '../../store/useSkinPassStore.ts';
import { ResultPill, ScorePill } from '../ui/ScorePill.tsx';
import { ImportantNotice, Toast } from '../ui/Toast.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { ListVerdictNote } from '../ui/ListVerdictNote.tsx';

const TABS = [
  { key: 'scan', label: '스캔', Icon: ScanLine },
  { key: 'dining', label: '카페·외식', Icon: Coffee },
  { key: 'log', label: '피부 로그', Icon: NotebookPen },
  { key: 'profile', label: '프로필', Icon: User },
] as const satisfies readonly { key: TabKey; label: string; Icon: unknown }[];

/**
 * 검색 창. 이름으로 찾고, 바코드 숫자를 넣으면 그 바코드로 조회한다(카메라를 쓸 수 없는 사람을 위한 길).
 * 서버에서 확인하지 못했을 때는 "없다"고 하지 않고 확인하지 못했다고 알린다.
 */
function QuickSearch({ onClose, onProduct, onBarcode }: { onClose: () => void; onProduct: (p: Product) => void; onBarcode: (code: string) => void }) {
  const [query, setQuery] = useState('');
  const profile = useSkinPassStore((s) => s.profile);
  const recent = useSkinPassStore((s) => s.recentProductIds);
  const setTab = useSkinPassStore((s) => s.setTab);
  const trimmed = query.trim();
  // 첫소리만 넣은 검색어("ㅅㄹㅁ")는 내장 상품과 메뉴에서 찾는다. 서버도 같은 규칙으로 찾아 최신 정보를 돌려준다(shared/engine/search.ts).
  const byInitials = isInitials(trimmed);
  const local = useMemo(() => (isInitials(trimmed) ? matchProductsByInitials(PRODUCTS, trimmed) : matchProducts(PRODUCTS, trimmed)), [trimmed]);
  // 숫자만 8자리 이상이면 바코드로 본다. 검증 숫자까지 맞아야 조회한다(잘못 친 숫자로 다른 상품을 열지 않게).
  const digits = /^\d{8,14}$/.test(trimmed);
  const barcode = digits && isEan(normalizeBarcode(trimmed)) ? normalizeBarcode(trimmed) : null;
  // 서버에 물을 검색어인지. 바코드 숫자만 빼고 모두 묻는다(초성과 영문도 서버가 내장 상품의 최신 정보를 찾아 준다).
  const searchable = trimmed.length > 0 && !digits;
  // 글자를 칠 때마다 요청하지 않도록, 입력이 0.2초 멈춘 뒤의 검색어(settled)로 묻는다. 한글은 낱자마다 입력이 바뀌어 요청이 많았다.
  const [settled, setSettled] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSettled(trimmed), 200);
    return () => clearTimeout(timer);
  }, [trimmed]);
  const { data, refetch, isFetching } = useQuery({ queryKey: ['products', settled], queryFn: async () => { const result = await searchProducts(settled); track('search'); return result; }, enabled: searchable && settled === trimmed });
  // 지금 검색어에 대한 답만 쓴다. 입력이 멈추기를 기다리는 동안에는 이전 검색어의 답이 남아 있다.
  const found = settled === trimmed ? data : undefined;
  const remote = found?.products;
  // 서버에서 확인하지 못해 내장 상품에서만 찾은 상태
  const unchecked = searchable && found?.unchecked === true;
  // 서버 답을 아직 받지 못한 상태. 이때 "없습니다"라고 하면 답이 오기 전에 틀린 말을 하게 된다.
  const waiting = searchable && found === undefined;
  const { data: allMenus = FRANCHISE_MENUS } = useQuery({ queryKey: ['menus'], queryFn: fetchMenus, placeholderData: FRANCHISE_MENUS });
  // 영문 별칭으로 찾은 것을 뒤에 덧붙인다(영문 검색어가 아니면 빈 목록). 이름으로 이미 찾은 것은 다시 넣지 않는다.
  // 별칭은 기기에만 있어서, 서버가 "없다"고 답해도 내장 상품은 보여야 한다.
  // 같은 상품인지는 ID나 바코드로 본다(서버의 행이 다른 ID를 가진 경우에도 한 번만 보이게).
  // 단, 서버의 행(a)이 다른 내장 상품의 ID를 가졌으면 바코드가 같아도 다른 상품으로 본다. 같다고 보면 차단되는 내장 상품이 목록에서 사라진다(독립 리뷰 16-5).
  const same = (a: { id: string; barcode?: string | null }, b: { id: string; barcode?: string | null }) => a.id === b.id || (!!a.barcode && a.barcode === b.barcode && !PRODUCTS.some((p) => p.id === a.id));
  const merge = <T extends { id: string; barcode?: string | null }>(found: readonly T[], extras: readonly T[]): T[] =>
    [...found, ...extras.filter((extra) => !found.some((item) => same(item, extra)))];
  const withAliases = <T extends { id: string; barcode?: string | null }>(found: readonly T[], pool: readonly T[]): T[] => merge(found, matchByAlias(pool, trimmed));
  const products = trimmed
    // 서버의 답이 있으면 그것을 앞에 두고, 내장 정보에서 찾은 것 중 서버 답에 없는 것만 덧붙인다(서버에 닿지 못했을 때를 위해서다).
    ? withAliases(remote ? merge(remote, byInitials ? local : []) : local, PRODUCTS)
    : recent.flatMap((id) => PRODUCTS.find((p) => p.id === id) ?? []);
  const menus = !trimmed ? [] : byInitials ? matchMenusByInitials(allMenus, trimmed) : withAliases(matchMenus(allMenus, { q: trimmed, category: null, trapsOnly: false }), allMenus);
  const row = 'flex min-h-14 w-full items-center justify-between gap-3 border-b border-hairline px-4 py-2 text-left hover:bg-canvas';
  return (
    <Sheet label="상품과 메뉴 검색" top onClose={onClose}>
      <div className="sticky top-0 flex items-center gap-2 border-b border-hairline bg-surface px-4">
        <Search size={20} strokeWidth={1.5} className="text-ink-muted" aria-hidden="true" />
        <input autoFocus type="text" data-autofocus role="searchbox" enterKeyHint="search" autoComplete="off" maxLength={40} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="상품·메뉴 이름 또는 바코드 숫자" aria-label="상품·메뉴 이름 또는 바코드 숫자"
          className="h-14 min-w-0 flex-1 bg-transparent outline-none" />
        <button type="button" onClick={onClose} aria-label="검색 닫기" className="-mr-3 grid size-11 place-items-center"><X size={20} strokeWidth={1.5} /></button>
      </div>
      {barcode && (
        <button type="button" className={row} onClick={() => { onClose(); onBarcode(barcode); }}>
          <span><span className="block">바코드 {barcode} 조회</span><span className="text-sm text-ink-muted">포장지의 바코드 숫자와 같은지 확인하세요</span></span>
        </button>
      )}
      {unchecked && (
        <div role="status" className="flex items-center justify-between gap-3 border-b border-hairline bg-canvas pl-4 text-sm text-ink-secondary">
          <span className="py-3">서버에서 확인하지 못해 기기에 저장된 상품에서만 찾았습니다.</span>
          <button type="button" disabled={isFetching} onClick={() => void refetch()} className="min-h-11 shrink-0 px-4 font-semibold underline underline-offset-4 disabled:opacity-50">다시 시도</button>
        </div>
      )}
      {products.length > 0 && <ListVerdictNote />}
      {!trimmed && products.length > 0 && <h2 className="px-4 pb-1 pt-4 text-sm text-ink-muted">최근 확인한 상품</h2>}
      {products.map((p) => {
        const r = tryAnalyzeProduct(p, profile);
        return (
          <button key={p.id} type="button" className={row} onClick={() => { onClose(); onProduct(p); }}>
            <span><span className="block">{p.name}</span><span className="text-sm text-ink-muted">{p.brand}</span></span>
            <ResultPill result={r} product={p} profile={profile} />
          </button>
        );
      })}
      {menus.map((m) => (
        <button key={m.id} type="button" className={row} onClick={() => { onClose(); setTab('dining', m.id); }}>
          <span><span className="block">{m.menuName}</span><span className="text-sm text-ink-muted">{m.brandName}</span></span>
          <ScorePill score={m.totalScore} grade={menuGrade(m, profile)} unverified={needsDairyCheck(m, profile)} />
        </button>
      ))}
      {products.length + menus.length === 0 && !barcode && (
        <p className="px-4 py-8 text-ink-secondary">
          {!trimmed ? '이름 일부만 입력해도 찾을 수 있습니다. 바코드 숫자를 입력해도 됩니다.'
            : digits ? (trimmed.length === 13 ? '바코드 숫자를 다시 확인해 주세요. 포장지의 숫자와 다른 곳이 있습니다.'
              : trimmed.length > 13 ? '바코드 숫자가 너무 깁니다. 8자리 또는 13자리입니다.'
              : '바코드 숫자는 8자리 또는 13자리입니다. 끝까지 입력했는지, 포장지의 숫자와 같은지 확인해 주세요.')
            : byInitials ? '초성으로는 기기에 저장된 상품과 메뉴만 찾습니다. 이름을 입력해 보세요.'
            : waiting ? '찾는 중입니다.'
            : unchecked ? '기기에 저장된 상품에는 없습니다. 연결 상태를 확인한 뒤 다시 시도해 주세요.'
            : '찾는 상품이 없습니다. 검색어를 줄이거나 바코드를 비춰 보세요.'}
        </p>
      )}
    </Sheet>
  );
}

export function AppShell({ children, searching, setSearching, onProduct, onBarcode }: {
  children: ReactNode;
  searching: boolean;
  setSearching: (open: boolean) => void;
  onProduct: (p: Product) => void;
  /** 검색에 입력한 바코드 숫자를 조회한다 */
  onBarcode: (code: string) => void;
}) {
  const toast = useSkinPassStore((s) => s.toast);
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
      <ImportantNotice />
      {/* 알림이 떠 있는 동안 아래를 비워, 알림이 화면 아래쪽 버튼을 덮지 않게 한다(알림 높이 44px + 간격 16px). */}
      <main key={tab} className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${toast ? 'pb-16' : ''}`}>{children}</main>
      {/* 메뉴 이름은 16px까지만 커진다. 네 칸에 나눠 담아야 해서, 글자를 크게 키운 화면에서 그대로 키우면 서로 겹친다. */}
      <nav aria-label="주 메뉴" className="grid shrink-0 grid-cols-4 border-t border-hairline bg-surface pb-[env(safe-area-inset-bottom)]">
        {TABS.map(({ key, label, Icon }) => (
          <button key={key} type="button" onClick={() => setTab(key)} aria-current={tab === key ? 'page' : undefined}
            className={`flex h-14 flex-col items-center justify-center gap-0.5 border-t-2 text-[clamp(13px,0.8125rem,16px)] ${tab === key ? 'border-ink font-semibold text-ink' : 'border-transparent text-ink-muted'}`}>
            <Icon size={20} strokeWidth={1.5} aria-hidden="true" />{label}
          </button>
        ))}
      </nav>
      <Toast />
      {searching && <QuickSearch onClose={() => setSearching(false)} onProduct={onProduct} onBarcode={onBarcode} />}
    </div>
  );
}
