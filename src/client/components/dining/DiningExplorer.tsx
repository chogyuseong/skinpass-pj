/**
 * 카페·외식 메뉴 목록. 검색, 분류, 함정 필터와 펼침 설명을 다룬다.
 * 줄마다 종류 그림(ui/FoodIcon.tsx)이 붙고, 처음 8줄은 차례로 올라오며, 펼친 설명은 180ms에 나타난다(2026-12-25).
 * 유제품이 든 메뉴는 펼치지 않아도 줄 아래에 "우유 없이 주문" 또는 "대신 고르기"가 보인다(lib/dairyFreeOrder.ts, 2026-12-28).
 * 이 줄은 펼침 버튼 밖에 둔다. 버튼 안에 두면 "아메리카노"처럼 대신 고를 메뉴 이름이 버튼의 이름이 되어 화면 읽기가 헷갈린다.
 * 같은 매장에서 바꿀 메뉴가 없으면 그렇다고 적는다(2027-01-01, QA-24).
 * 펼친 칸 맨 위에는 내가 피하는 것 알림이 있다(MenuAvoidNotice.tsx, QA-22). 검색은 초성도 받는다(QA-23).
 */

import { SwitchMark } from '../ui/SwitchMark.tsx';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { FRANCHISE_MENUS } from '../../../shared/data/seedData.ts';
import { isDairyTrap, isInitials, matchByAlias, matchMenus, matchMenusByInitials } from '../../../shared/engine/search.ts';
import type { FranchiseCategory, FranchiseMenu } from '../../../shared/types/domain.ts';
import { isMilkAbsent } from '../../../shared/data/seedHelpers.ts';
import { menuLogName } from '../../lib/logFood.ts';
import { fetchMenus } from '../../lib/api.ts';
import { dairyFreeOrder } from '../../lib/dairyFreeOrder.ts';
import { inBundledOrder, menuAxes } from '../../lib/menu.ts';
import { MenuAvoidNotice } from './MenuAvoidNotice.tsx';
import { todayCountOf, useSkinPassStore } from '../../store/useSkinPassStore.ts';
import { keyDate, useToday } from '../../lib/useToday.ts';
import { MenuPill } from '../ui/ScorePill.tsx';
import { PortionPicker } from '../ui/PortionPicker.tsx';
import { FoodIcon } from '../ui/FoodIcon.tsx';
import { foodArt } from '../../lib/foodKind.ts';
import { riseIn } from '../../lib/riseIn.ts';
import { scalePortion, type Portion } from '../../lib/portion.ts';

const CATEGORIES: readonly [FranchiseCategory | null, string][] = [[null, '전체'], ['meal', '식사'], ['burger', '버거·샌드위치'], ['pizza', '피자'], ['chicken', '치킨'], ['bunsik', '분식'], ['cafe', '카페'], ['bakery', '베이커리']];

// order: 목록에서 몇 번째인지. 처음 8줄만 40ms씩 차례로 올라온다(lib/riseIn.ts). 차단 모드에서는 움직이지 않는다.
function MenuRow({ menu, open, onToggle, order }: { menu: FranchiseMenu; open: boolean; onToggle: () => void; order: number }) {
  const profile = useSkinPassStore((s) => s.profile);
  const addLog = useSkinPassStore((s) => s.addLog);
  const focusId = useSkinPassStore((s) => s.focusMenuId);
  const ref = useRef<HTMLLIElement>(null);
  const [portion, setPortion] = useState<Portion>(1);
  const logName = menuLogName(menu);
  // 켜 둔 채 날짜가 바뀌면 "오늘 n번"을 새 오늘로 다시 센다(QA-01).
  const today = useToday();
  const todayCount = useSkinPassStore((s) => todayCountOf(s.logs, logName, keyDate(today)));
  const eaten = scalePortion({ axes: menuAxes(menu), totalScore: menu.totalScore }, portion);
  useEffect(() => { if (focusId === menu.id) ref.current?.scrollIntoView?.({ block: 'center' }); }, [focusId, menu.id]);
  const rise = riseIn(order, profile.strictDairyFree);
  // "안전하게"는 우유 알레르기에 안전하다는 말로 읽혀 "주문할 때"로 바꿨다(2026-12-28).
  // 안내(hiddenTrapNote)의 제목은 숨은 함정(search.ts의 isDairyTrap)인 메뉴에만 "숨은 함정"이고, 나머지는 "알아둘 점"이다(2027-01-01, QA-26).
  const details: [string, string | null][] = [[isDairyTrap(menu) ? '숨은 함정' : '알아둘 점', menu.hiddenTrapNote], ['주문할 때', menu.safeCustomTip], ['대신 고를 메뉴', menu.cleanSwapMenu]];
  const howTo = dairyFreeOrder(menu, profile.strictDairyFree);
  return (
    // 메뉴가 300줄이라 화면 밖의 줄은 그리지 않는다(content-visibility). 5.75rem은 접힌 줄의 대략 높이고, 한 번 그린 줄은 실제 높이를 기억한다(auto).
    <li ref={ref} className={`card overflow-hidden [contain-intrinsic-size:auto_5.75rem] [content-visibility:auto] ${rise.className}`} style={rise.style}>
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex min-h-16 w-full flex-wrap items-center gap-x-3 gap-y-1 py-2.5 pl-3 pr-4 text-left">
        {/* 종류 그림. 비슷한 글자 줄만 이어지던 목록을 훑어볼 때 종류가 먼저 보이게 한다(2026-12-25). 화면 읽기에서는 숨긴다. */}
        <FoodIcon {...foodArt({ name: menu.menuName, category: menu.category, brand: menu.brandName })} size={44} />
        {/* 글자를 키우면 이름 칸이 5rem보다 좁아지기 전에 등급과 화살표가 아랫줄로 내려간다. 그림(44px)이 커지지 않아 전에는 이름이 한 글자씩 세로로 쌓였다.
            5rem인 까닭: 390px·글자 200%의 카드 안쪽(약 237px)에 그림(44) + 간격(24) + 이름 칸이 함께 들어간다. 6rem(192)이면 그림만 한 줄에 남았다. */}
        <span className="min-w-[min(100%,5rem)] flex-1">
          <span className="block">{menu.menuName}</span>
          {/* 함정 메뉴가 많아 줄마다 주황 경고 아이콘이 붙으면 경고가 경고로 읽히지 않는다. 상호명 뒤에 같은 흐린 글자로만 적는다(2026-12-17).
              삼각형 경고 아이콘은 결과 창의 "유제품과 당이 함께 많습니다"처럼 드문 진짜 경고에만 쓴다. */}
          <span className="block text-sm text-ink-muted">
            {menu.brandName}
            {isDairyTrap(menu) && <> · 숨은 함정</>}
          </span>
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-1">
          <MenuPill menu={menu} profile={profile} />
          <ChevronDown size={20} strokeWidth={1.5} aria-hidden="true" className={`transition-transform duration-180 ${open ? 'rotate-180' : ''}`} />
        </span>
      </button>
      {howTo && (
        <p className="border-t border-hairline px-4 py-2.5 text-sm">
          {howTo.kind === 'none' ? <span className="text-ink-secondary">{howTo.text}</span> : (
            <>
              <b className="font-semibold">{howTo.kind === 'order' ? '우유 없이 주문' : '대신 고르기'}</b>
              <span className="text-ink-secondary">: {howTo.text}</span>
            </>
          )}
        </p>
      )}
      {open && (
        // 펼친 설명은 180ms에 살짝 내려오며 나타난다(index.css의 .expand-in).
        <div className="expand-in border-t border-hairline bg-canvas px-4 pb-4 pt-3">
          <MenuAvoidNotice menu={menu} />
          <dl className="space-y-3 text-sm">
            {details.map(([term, text]) => text && <div key={term}><dt className="font-semibold">{term}</dt><dd className="text-ink-secondary">{text}</dd></div>)}
          </dl>
          {profile.strictDairyFree && menu.cleanSwapMenu && <p className="mt-3 text-sm">대신 고를 메뉴도 우유 성분을 매장에 확인한 뒤 주문하세요.</p>}
          {menu.dairyStatus === 'unverified' && !isMilkAbsent(menu) && <p className="mt-3 text-sm">우유 성분 여부가 확인되지 않은 메뉴입니다. 알레르기가 있다면 매장에 먼저 확인하세요.</p>}
          <p className="mt-3 text-xs text-ink-muted">{menu.officialSourceNote}</p>
          <div className="mt-3"><PortionPicker value={portion} onChange={setPortion} /></div>
          {/* 누를 때마다 기록이 하나씩 생긴다. 몇 번 기록됐는지 보여 줘야 한 번과 여러 번을 구분할 수 있다(tests/diningRepeatLog.test.tsx). */}
          {/* 화면 낭독기에는 알림(toast)이 이미 읽히므로 여기는 읽기 영역(role=status)으로 두지 않는다. 두 번 읽힌다. */}
          <p className="mt-2 text-sm font-semibold empty:hidden">{todayCount > 0 && <>✓ 오늘 {todayCount}번 기록했습니다</>}</p>
          <button type="button" className="btn-secondary mt-2 h-12 w-full text-sm"
            onClick={() => addLog({ name: logName, ...eaten, ...(portion === 1 ? {} : { portion }) })}>
            {todayCount > 0 ? '한 번 더 먹었어요' : '이 메뉴 먹었어요'} (+{eaten.totalScore}pt)
          </button>
        </div>
      )}
    </li>
  );
}

export function DiningExplorer() {
  const focusId = useSkinPassStore((s) => s.focusMenuId);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState<FranchiseCategory | null>(null);
  const [trapsOnly, setTrapsOnly] = useState(false);
  const [open, setOpen] = useState<string | null>(focusId);
  useEffect(() => {
    if (!focusId) return;
    setQ('');
    setCategory(null);
    setTrapsOnly(false);
    setOpen(focusId);
  }, [focusId]);
  const { data: served = FRANCHISE_MENUS } = useQuery({ queryKey: ['menus'], queryFn: fetchMenus, placeholderData: FRANCHISE_MENUS });
  // 서버 목록(이름순)이 와도 보이던 줄의 순서가 바뀌지 않게 내장 순서로 둔다(lib/menu.ts, QA-21).
  const menus = inBundledOrder(served);
  // 분류와 함정 필터는 어느 검색에나 똑같이 건다.
  const filtered = matchMenus(menus, { q: '', category, trapsOnly });
  // 첫소리만 넣으면("ㅇㅁㄹㅋㄴ") 홈 검색과 같은 초성 검색이다(QA-23).
  // 그 밖에는 이름으로 찾고, 영문이나 두 글자 이상의 한글 낱말이 있으면 별칭으로 찾은 메뉴도 덧붙인다("스벅 라떼", QA-20).
  const named = matchMenus(menus, { q, category, trapsOnly });
  const visible = isInitials(q) ? matchMenusByInitials(filtered, q)
    : [...named, ...matchByAlias(filtered, q).filter((extra) => !named.some((m) => m.id === extra.id))];
  return (
    <div>
      <h2 className="sr-only">카페·외식 메뉴</h2>
      <div className="sticky top-0 z-10 space-y-3 bg-canvas/90 px-5 pb-3 pt-4 backdrop-blur-md short:static">
        <label className="card flex items-center gap-2 px-4">
          <Search size={20} strokeWidth={1.5} className="text-ink-muted" aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} maxLength={40} placeholder="브랜드나 메뉴 이름" aria-label="브랜드나 메뉴 이름" className="h-12 min-w-0 flex-1 bg-transparent outline-none" />
        </label>
        <div className="scrollbar-none -mx-5 flex gap-2 overflow-x-auto px-5" role="group" aria-label="분류">
          {CATEGORIES.map(([key, label]) => (
            <button key={label} type="button" aria-pressed={category === key} onClick={() => setCategory(key)}
              className={`h-10 shrink-0 rounded-full border px-4 text-sm ${category === key ? 'border-brand bg-brand font-semibold text-white' : 'border-hairline bg-surface text-ink-secondary'}`}>{label}</button>
          ))}
        </div>
        {/* 프로필의 스위치와 같은 모양. 속은 그대로 체크 상자(input)라 키보드(Space)와 화면 읽기는 체크 상자로 동작한다.
            상자는 보이지 않게 덮어 두고(sr-only가 아니라 투명) 줄 전체(44px)를 누를 수 있다. 포커스 테는 스위치 모양에 그린다. */}
        <label className="relative flex min-h-11 cursor-pointer items-center justify-between gap-4 px-1 text-sm">
          숨은 유제품 함정만
          <input type="checkbox" checked={trapsOnly} onChange={(e) => setTrapsOnly(e.target.checked)} className="peer absolute inset-0 size-full cursor-pointer opacity-0" />
          <SwitchMark on={trapsOnly} className="peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand" />
        </label>
      </div>
      {/* 어림 안내는 고정이라 읽기 영역(aria-live) 밖에 둔다. 메뉴 수가 바뀔 때마다 다시 읽지 않게 하려는 것이다. */}
      <p className="px-6 pt-3 text-sm text-ink-muted">점수는 어림잡은 값이고, 사진은 같은 종류의 음식입니다. 우유 성분은 매장에 확인하세요.</p>
      <p className="px-6 pb-2 text-sm text-ink-muted" aria-live="polite">메뉴 {visible.length}개</p>
      <ul className="space-y-2 px-5 pb-6 wide:grid wide:grid-cols-2 wide:items-start wide:gap-2.5 wide:space-y-0">
        {visible.map((m, i) => <MenuRow key={m.id} menu={m} order={i} open={open === m.id} onToggle={() => setOpen(open === m.id ? null : m.id)} />)}
      </ul>
      {visible.length === 0 && <p className="mx-5 card p-6 text-ink-secondary">조건에 맞는 메뉴가 없습니다. 검색어를 줄이거나 필터를 꺼 보세요.</p>}
    </div>
  );
}
