/**
 * 앱의 틀: 위쪽 제목과 검색, 본문, 아래쪽 탭 4개, 알림. 탭을 추가하려면 TABS와 App.tsx를 함께 고친다.
 */

import { useQuery } from '@tanstack/react-query';
import { Coffee, House, NotebookPen, ScanLine, Search, User, X } from 'lucide-react';
import { type CSSProperties, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FRANCHISE_MENUS, PRODUCTS } from '../../../shared/data/seedData.ts';
import { GENERAL_BRAND } from '../../../shared/data/seedHelpers.ts';
import { isEan, normalizeBarcode } from '../../../shared/engine/barcode.ts';
import { tryAnalyzeProduct } from '../../../shared/engine/productAnalysis.ts';
import { isInitials, matchByAlias, matchMenus, matchMenusByInitials, matchProducts, matchProductsByInitials } from '../../../shared/engine/search.ts';
import type { FranchiseMenu, Product } from '../../../shared/types/domain.ts';
import { fetchMenus, searchProducts } from '../../lib/api.ts';
import { inBundledOrder } from '../../lib/menu.ts';
import { dayKey } from '../../lib/format.ts';
import { track } from '../../lib/usage.ts';
import { todayLoad, useSkinPassStore, type TabKey } from '../../store/useSkinPassStore.ts';
import { MenuPill, ResultPill } from '../ui/ScorePill.tsx';
import { ImportantNotice, Toast } from '../ui/Toast.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { ListVerdictNote } from '../ui/ListVerdictNote.tsx';
import { Logo } from '../ui/Logo.tsx';
import { FoodIcon } from '../ui/FoodIcon.tsx';
import { foodArt } from '../../lib/foodKind.ts';
import { ManualLogSheet } from '../log/ManualLogSheet.tsx';
import { loadStatus, recordedOf } from '../../lib/loadStatus.ts';
import { keyDate, useToday } from '../../lib/useToday.ts';
import { useRecentProducts } from '../../lib/useRecentProducts.ts';
import { trackTab } from '../../lib/sheetHistory.ts';

// 시안(skinpass.html)처럼 스캔을 가운데의 둥근 brand 색 원으로 둔다. 시안에 없던 프로필은 설정(유제품 차단, 알림, 기록 내보내기)이 있어 남긴다.
const TABS = [
  { key: 'home', label: '홈', Icon: House },
  { key: 'dining', label: '카페·외식', Icon: Coffee },
  { key: 'scan', label: '스캔', Icon: ScanLine },
  { key: 'log', label: '피부 로그', Icon: NotebookPen },
  { key: 'profile', label: '프로필', Icon: User },
] as const satisfies readonly { key: TabKey; label: string; Icon: unknown }[];

/**
 * 위쪽 제목줄의 오늘 부하 표시. 누르면 피부 로그로 간다.
 * 홈에서는 보이지 않는다. 홈의 부하 카드가 같은 상태를 이미 보여 줘서, 한 화면에 같은 말이 세 번 나왔다(2026-12-10).
 */
function LoadPill() {
  const onHome = useSkinPassStore((s) => s.tab === 'home');
  // 켜 둔 채 날짜가 바뀌면 새 오늘로 센다(QA-01, lib/useToday.ts).
  const today = useToday();
  const load = useSkinPassStore((s) => todayLoad(s.logs, keyDate(today)));
  const budget = useSkinPassStore((s) => s.profile.dailyLoadBudget);
  const setTab = useSkinPassStore((s) => s.setTab);
  const recorded = useSkinPassStore((s) => recordedOf(s.logs.filter((l) => dayKey(l.consumedAt) === today)));
  const status = loadStatus(load, budget, recorded);
  if (onHome) return null;
  return (
    <button type="button" onClick={() => setTab('log')} aria-label={`오늘 피부 부하 ${status.label}. 피부 로그 보기`}
      className="flex min-h-8 items-center gap-1.5 whitespace-nowrap rounded-full border border-hairline bg-surface px-2.5 text-xs font-medium active:scale-95">
      <span className={`size-2 rounded-full ${status.dot}`} aria-hidden="true" />{status.label}
    </button>
  );
}

/** 빈 검색 창에서 눌러 볼 검색어. 이름, 초성, 메뉴로 모두 찾을 수 있다는 것을 보여 준다. */
const EXAMPLES = ['라떼', '신라면', 'ㅅㄹㅁ', '떡볶이'];

/**
 * 검색 창. 이름으로 찾고, 바코드 숫자를 넣으면 그 바코드로 조회한다(카메라를 쓸 수 없는 사람을 위한 길).
 * 찾지 못했을 때는 바코드 스캔과 직접 기록으로 이어 준다(2026-12-31 점검). 등록된 상품이 적어 자주 만나는 화면이라 막다른 길이 되면 안 된다.
 * 서버에서 확인하지 못했을 때는 "없다"고 하지 않고 확인하지 못했다고 알린다.
 */
function QuickSearch({ onClose, onProduct, onBarcode }: { onClose: () => void; onProduct: (p: Product) => void; onBarcode: (code: string) => void }) {
  const [query, setQuery] = useState('');
  const profile = useSkinPassStore((s) => s.profile);
  // 서버에만 있는 상품도 최근 목록에 넣는다(QA-02, lib/useRecentProducts.ts). 못 불러온 항목만 빠진다.
  const recent = useRecentProducts();
  const setTab = useSkinPassStore((s) => s.setTab);
  const openScan = useSkinPassStore((s) => s.openScan);
  const [manual, setManual] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const trimmed = query.trim();
  // 첫소리만 넣은 검색어("ㅅㄹㅁ")는 내장 상품과 메뉴에서 찾는다. 서버도 같은 규칙으로 찾아 최신 정보를 돌려준다(shared/engine/search.ts).
  const byInitials = isInitials(trimmed);
  const local = useMemo(() => (isInitials(trimmed) ? matchProductsByInitials(PRODUCTS, trimmed) : matchProducts(PRODUCTS, trimmed)), [trimmed]);
  // 숫자만 8자리 이상이면 바코드로 본다. 검증 숫자까지 맞아야 조회한다(잘못 친 숫자로 다른 상품을 열지 않게).
  const digits = /^\d{8,14}$/.test(trimmed);
  const barcode = digits && isEan(normalizeBarcode(trimmed)) ? normalizeBarcode(trimmed) : null;
  // 서버에 물을 검색어인지. 바코드 숫자만 빼고 모두 묻는다(초성과 별칭도 서버가 내장 상품의 최신 정보를 찾아 준다).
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
  // 별칭(영문·한글 줄임말)으로 찾은 것을 뒤에 덧붙인다(별칭 검색어가 아니면 빈 목록). 이름으로 이미 찾은 것은 다시 넣지 않는다.
  // 별칭은 기기에만 있어서, 서버가 "없다"고 답해도 내장 상품은 보여야 한다.
  // 같은 상품인지는 ID나 바코드로 본다(서버의 행이 다른 ID를 가진 경우에도 한 번만 보이게).
  // 단, 서버의 행(a)이 다른 내장 상품의 ID를 가졌으면 바코드가 같아도 다른 상품으로 본다. 같다고 보면 차단되는 내장 상품이 목록에서 사라진다(독립 리뷰 16-5).
  const same = (a: { id: string; barcode?: string | null }, b: { id: string; barcode?: string | null }) => a.id === b.id || (!!a.barcode && a.barcode === b.barcode && !PRODUCTS.some((p) => p.id === a.id));
  const merge = <T extends { id: string; barcode?: string | null }>(found: readonly T[], extras: readonly T[]): T[] =>
    [...found, ...extras.filter((extra) => !found.some((item) => same(item, extra)))];
  const withAliases = <T extends Product | FranchiseMenu>(found: readonly T[], pool: readonly T[]): T[] => merge(found, matchByAlias(pool, trimmed));
  /**
   * 서버의 답이 와도 먼저 보인 줄(shown)은 자리를 지킨다(2027-01-01, QA-21). 서버는 이름순이라 그대로 앞에 두면 누르려던 줄이 바뀌었다.
   * 같은 상품(same)의 서버 행이 있으면 그 자리에서 내용만 바꾸고, 서버에만 있는 상품은 아래에 붙인다. 서버 행은 하나도 빠지지 않는다.
   * 서버 답에 없는 내장 상품은 지금까지처럼 정한다. 이름 검색은 서버가 기준이라 뺀다(서버에서 내려간 상품이 계속 보이지 않게).
   * 초성과 별칭으로 찾은 것은 기기에만 있는 규칙이라 남긴다.
   */
  const inPlace = (shown: readonly Product[], server: readonly Product[]): Product[] => {
    const used = new Set<Product>();
    const rows = shown.flatMap((item) => {
      const fresh = server.filter((row) => !used.has(row) && same(row, item));
      fresh.forEach((row) => used.add(row));
      return fresh.length > 0 ? fresh : byInitials || !local.includes(item) ? [item] : [];
    });
    return [...rows, ...server.filter((row) => !used.has(row))];
  };
  // 서버 답을 받기 전에 보이는 줄: 내장 상품에서 이름(또는 초성)으로 찾은 것과 별칭으로 찾은 것.
  const shown = withAliases(local, PRODUCTS);
  const products = trimmed ? (remote ? inPlace(shown, remote) : shown) : recent.products;
  // 메뉴도 서버 목록이 오면 순서가 바뀌지 않게 내장 순서로 둔다(lib/menu.ts).
  const menuPool = inBundledOrder(allMenus);
  const foundMenus = !trimmed ? [] : byInitials ? matchMenusByInitials(menuPool, trimmed) : withAliases(matchMenus(menuPool, { q: trimmed, category: null, trapsOnly: false }), menuPool);
  // 브랜드 없는 음식은 유형 예시 상품과 이름이 같은 것이 많다(비빔밥). 원재료까지 보이는 상품만 남긴다.
  const menus = foundMenus.filter((m) => m.brandName !== GENERAL_BRAND || !products.some((p) => p.name === m.menuName));
  const row = 'flex min-h-14 w-full flex-wrap items-center gap-x-3 gap-y-1 border-b border-hairline px-4 py-2 text-left hover:bg-canvas';
  return (
    <Sheet label="상품과 메뉴 검색" top onClose={onClose}>
      <div className="sticky top-0 flex items-center gap-2 border-b border-hairline bg-surface px-4">
        <Search size={20} strokeWidth={1.5} className="text-ink-muted" aria-hidden="true" />
        <input ref={input} autoFocus type="text" data-autofocus role="searchbox" enterKeyHint="search" autoComplete="off" maxLength={40} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="상품·메뉴 이름 또는 바코드 숫자" aria-label="상품·메뉴 이름 또는 바코드 숫자"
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
            <FoodIcon {...foodArt(p)} size={40} />
            {/* 글자를 키우면 이름 칸이 5rem보다 좁아지기 전에 판정이 아랫줄로 내려간다(카페·외식 줄과 같은 규칙). */}
            <span className="min-w-[min(100%,5rem)] flex-1"><span className="block">{p.name}</span><span className="text-sm text-ink-muted">{p.brand}</span></span>
            <span className="ml-auto shrink-0"><ResultPill result={r} product={p} profile={profile} /></span>
          </button>
        );
      })}
      {menus.map((m) => (
        <button key={m.id} type="button" className={row} onClick={() => { onClose(); setTab('dining', m.id); }}>
          <FoodIcon {...foodArt({ name: m.menuName, category: m.category, brand: m.brandName })} size={40} />
          <span className="min-w-[min(100%,5rem)] flex-1"><span className="block">{m.menuName}</span><span className="text-sm text-ink-muted">{m.brandName}</span></span>
          <span className="ml-auto shrink-0"><MenuPill menu={m} profile={profile} /></span>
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
            : '찾는 상품이 없습니다. 검색어를 줄여 보거나, 아래 방법으로 이어가세요.'}
        </p>
      )}
      {!trimmed && products.length === 0 && (
        <div role="group" aria-label="검색 예시" className="-mt-4 flex flex-wrap gap-2 px-4 pb-6">
          {/* 누르면 버튼이 사라지므로 포커스를 입력 칸으로 옮긴다(QA-05와 같은 이유). */}
          {EXAMPLES.map((word) => (
            <button key={word} type="button" onClick={() => { setQuery(word); input.current?.focus(); }} className="min-h-11 rounded-full border border-hairline px-4 text-sm font-medium">{word}</button>
          ))}
        </div>
      )}
      {searchable && !waiting && products.length + menus.length === 0 && (
        <div className="-mt-4 flex flex-wrap gap-2 px-4 pb-6">
          <button type="button" onClick={() => { onClose(); openScan('barcode'); }} className="btn-primary min-h-12 flex-1 basis-[min(100%,9rem)] px-4">바코드 스캔</button>
          <button type="button" onClick={() => setManual(true)} className="btn-secondary min-h-12 flex-1 basis-[min(100%,9rem)] px-4">직접 기록</button>
        </div>
      )}
      {manual && <ManualLogSheet initialName={byInitials ? '' : trimmed} onClose={() => setManual(false)} onSaved={() => { setManual(false); onClose(); }} />}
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
  const onboarded = useSkinPassStore((s) => s.onboarded);
  // 화면 안의 버튼으로 탭이 바뀌거나(홈의 "바코드 스캔하기" 등, main은 탭마다 새로 그려져 누른 버튼이 사라진다) 시작 안내 창이 닫혀
  // 포커스가 body로 떨어지면 본문(main)으로 옮긴다(QA-05). 화면 읽기 프로그램이 처음으로 돌아가지 않게 하기 위해서다.
  // - 마지막으로 포커스를 가졌던 요소가 화면에서 사라진 경우에만 옮긴다. 처음 열 때나 알림으로 열려 탭이 바뀐 때(포커스를 가진 적 없음)는 옮기지 않는다.
  // - 아래쪽 탭 버튼처럼 포커스가 남아 있거나, 열린 창(dialog)이 있으면 건드리지 않는다. 창이 닫힐 때 Sheet가 여는 버튼으로 되돌리는 동작이 먼저다.
  const mainRef = useRef<HTMLElement>(null);
  const lastFocused = useRef<Element | null>(null);
  useEffect(() => {
    const onFocus = (e: FocusEvent) => { lastFocused.current = e.target instanceof Element ? e.target : null; };
    document.addEventListener('focusin', onFocus);
    return () => document.removeEventListener('focusin', onFocus);
  }, []);
  // StrictMode에서 효과가 두 번 실행돼도 처음 열 때 옮기지 않도록, 바뀌었는지는 앞의 값과 비교해 본다.
  const seen = useRef({ tab, onboarded });
  useEffect(() => {
    const changed = seen.current.tab !== tab || (!seen.current.onboarded && onboarded);
    seen.current = { tab, onboarded };
    if (!changed) return;
    const lost = !document.activeElement || document.activeElement === document.body;
    const removed = lastFocused.current !== null && !lastFocused.current.isConnected;
    if (lost && removed && !document.querySelector('dialog[open]')) mainRef.current?.focus({ preventScroll: true });
  }, [tab, onboarded]);
  // 홈이 아닌 탭에서 뒤로 가기를 누르면 앱을 벗어나지 않고 홈으로 간다(QA-11, lib/sheetHistory.ts).
  // 어느 동작으로 탭이 바뀌든(아래 탭, 화면 안의 버튼, 검색 창의 메뉴) 여기서 한 번 알린다. 사라질 때는 홈으로 돌려 둔다.
  useEffect(() => {
    trackTab(tab === 'home' ? null : () => useSkinPassStore.getState().setTab('home'));
    return () => trackTab(null);
  }, [tab]);
  // 고른 탭이 전보다 오른쪽이면 1, 왼쪽이면 -1. 본문이 그쪽에서 밀려 들어온다.
  const [slide, setSlide] = useState({ tab, dir: 0 });
  if (slide.tab !== tab) {
    const at = (key: TabKey) => TABS.findIndex((t) => t.key === key);
    setSlide({ tab, dir: Math.sign(at(tab) - at(slide.tab)) });
  }
  // 아래로 읽는 동안 탭바를 조금 줄인다(index.css의 .dock). 스크롤마다 다시 그리지 않도록 표시만 바꾼다.
  const dock = useRef<HTMLElement>(null);
  useEffect(() => {
    const main = mainRef.current;
    if (!main) return;
    let last = main.scrollTop;
    const set = (on: boolean) => { if (dock.current) dock.current.dataset.compact = String(on); };
    set(false);
    const onScroll = () => {
      const y = main.scrollTop;
      if (Math.abs(y - last) < 8) return;
      set(y > last && y > 40);
      last = y;
    };
    main.addEventListener('scroll', onScroll, { passive: true });
    return () => main.removeEventListener('scroll', onScroll);
  }, [tab]);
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
    <div data-tab={tab} className="app-shell relative mx-auto flex h-dvh overflow-hidden max-w-[var(--app-width)] flex-col border-hairline bg-canvas pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] min-[841px]:border-x">
      {/* 글자를 크게 키운 화면에서는 오른쪽 버튼들이 다음 줄로 내려간다(로고 글자가 한 글자씩 꺾이지 않게).
          내려간 줄이 360px 화면·글자 200%에서 3px 넘쳐 가로 스크롤이 생겨, 오른쪽 여백을 8px에서 2px로 줄였다(검색 버튼 칸이 44px라 아이콘은 가장자리에서 20px 떨어져 있다). */}
      <header className="app-header flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-y-1 py-1 pl-5 short:min-h-11 short:py-0">
        <h1><Logo /></h1>
        <div className="ml-auto flex items-center gap-1 pr-0.5">
          <LoadPill />
          <button type="button" onClick={() => setSearching(true)} aria-label="검색" aria-keyshortcuts="Meta+K Control+K" className="grid size-11 place-items-center text-ink-secondary">
            <Search size={20} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </header>
      <ImportantNotice />
      {/* 알림이 떠 있는 동안 아래를 비워, 알림이 화면 아래쪽 버튼을 덮지 않게 한다(알림 높이 44px + 간격 16px). */}
      {/* 탭을 바꾸면 main이 새로 그려지며 .view-in으로 고른 탭 쪽에서 밀려 들어온다(--dir). 키프레임이 처음 모습만 적혀 있어 끝나면 transform이 남지 않는다.
          그래서 카페·외식의 sticky 검색줄과 알림(fixed)의 자리가 움직임이 끝난 뒤 그대로다.
          relative: 안쪽의 sr-only(absolute) 글이 main 안에 머물게 한다. 없으면 그 글이 문서 높이를 늘려 낮은 화면에서 앱 전체가 밀려 올라갔다(홈의 체크인 안내, 2026-12-25). */}
      <main key={tab} ref={mainRef} tabIndex={-1} style={{ '--dir': slide.dir } as CSSProperties} className={`view-in relative min-h-0 outline-none flex-1 overflow-y-auto overscroll-contain ${toast ? 'pb-[calc(var(--dock)+3.75rem)]' : 'pb-[var(--dock)]'}`}>{children}</main>
      {/* 메뉴 이름은 12px(글자 단계의 가장 작은 칸)에서 시작해 14px까지만 커진다. 다섯 칸에 나눠 담아야 해서, 글자를 크게 키운 화면에서 그대로 키우면 서로 겹친다. */}
      <nav ref={dock} aria-label="주 메뉴" className="dock glass absolute inset-x-3 bottom-[var(--dock-gap)] z-20 mx-auto grid max-w-[30rem] grid-cols-5 rounded-full p-1">
        <span data-tab-pill={tab} aria-hidden="true" className="dock-pill" style={{ '--tab': TABS.findIndex((t) => t.key === tab) } as CSSProperties}><span key={tab} className="dock-gel" /></span>
        {TABS.map(({ key, label, Icon }) => {
          const current = tab === key;
          return (
            <button key={key} type="button" onClick={() => setTab(key)} aria-current={current ? 'page' : undefined}
              className={`relative flex h-15 min-w-0 flex-col items-center justify-center gap-0.5 rounded-full short:h-10 short:flex-row short:gap-2 text-[clamp(12px,0.75rem,14px)] ${current ? 'font-semibold text-ink' : 'font-medium text-ink-secondary'}`}>
              {key === 'scan'
                // 스캔은 가장 자주 쓰는 행동이라 brand 색 원으로 눈에 띄게 한다. 고른 표시(.dock-pill)는 다른 탭과 같다.
                ? <span className={`grid aspect-square w-8 max-w-full place-items-center rounded-full bg-brand text-white shadow-sm`}><Icon size={18} strokeWidth={2} aria-hidden="true" /></span>
                : (
                  <span className="relative grid h-8 place-items-center">
                    <Icon size={22} strokeWidth={current ? 2.2 : 1.75} aria-hidden="true" className={`relative transition-colors duration-200 ${current ? 'text-brand' : ''}`} />
                  </span>
                )}
              {label}
            </button>
          );
        })}
      </nav>
      <Toast />
      {searching && <QuickSearch onClose={() => setSearching(false)} onProduct={onProduct} onBarcode={onBarcode} />}
    </div>
  );
}
