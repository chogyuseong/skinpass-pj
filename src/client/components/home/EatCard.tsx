/**
 * 홈의 "먹기 전에 확인"(2026-12-28 음식 사진). 먹기 전에 무엇이 들었는지 찾아보는 길을 한 카드에 모은다.
 * - 사진 읽기가 준비되면(lib/photo.ts) 첫 버튼은 "음식 사진 찍기"이고, 그 아래 바코드와 카페·외식, 검색 줄이 있다.
 * - 준비 전에는 첫 버튼이 "바코드로 확인"이다. 맨 아래 작은 줄에 사진이 준비 중이라고 알리고 "예시 보기"로 사진 갈래를 연다.
 *   준비되지 않은 기능을 된다고 말하지 않는다.
 * - 스캔 탭의 갈래는 store의 openScan으로 정한다(components/photo/ScanTab.tsx).
 * - 전에 홈에 따로 있던 두 버튼(우유 없이 고르는 법, 상품 스캔), 검색 줄, "베타라 등록된 상품이 아직 적습니다"를 이 카드로 옮겼다.
 * 이웃 버튼은 gap으로 띄우고, 글자를 키우면 위아래로 쌓인다.
 * 확인할 테스트: tests/eatCard.test.tsx
 */

import { Camera, Coffee, ScanLine, Search } from 'lucide-react';
import { usePhotoStatus } from '../../lib/photo.ts';
import { useSkinPassStore } from '../../store/useSkinPassStore.ts';

export function EatCard({ onSearch }: { onSearch: () => void }) {
  const ready = usePhotoStatus().ready;
  const openScan = useSkinPassStore((s) => s.openScan);
  const setTab = useSkinPassStore((s) => s.setTab);
  const row = 'grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-2';
  return (
    <section aria-labelledby="eat-title" className="card space-y-2 p-4">
      <h2 id="eat-title" className="mb-2 text-lg font-bold">먹기 전에 확인</h2>
      {ready ? (
        <>
          <button type="button" onClick={() => openScan('photo')} className="btn-primary min-h-12 w-full px-3">
            <Camera size={18} strokeWidth={2} aria-hidden="true" />음식 사진 찍기
          </button>
          <div className={row}>
            <button type="button" onClick={() => openScan('barcode')} className="btn-secondary min-h-12 px-3 text-sm">
              <ScanLine size={18} strokeWidth={2} aria-hidden="true" />바코드
            </button>
            <button type="button" onClick={() => setTab('dining')} className="btn-secondary min-h-12 px-3 text-sm">
              <Coffee size={18} strokeWidth={2} aria-hidden="true" />카페·외식
            </button>
          </div>
        </>
      ) : (
        <div className={row}>
          <button type="button" onClick={() => openScan('barcode')} className="btn-primary min-h-12 px-3">
            <ScanLine size={18} strokeWidth={2} aria-hidden="true" />바코드로 확인
          </button>
          <button type="button" onClick={() => setTab('dining')} className="btn-secondary min-h-12 px-3">
            <Coffee size={18} strokeWidth={2} aria-hidden="true" />카페·외식 메뉴
          </button>
        </div>
      )}
      <button type="button" onClick={onSearch} className="flex min-h-12 w-full items-center gap-3 rounded-[var(--radius-control)] border border-hairline px-4 text-left text-sm text-ink-muted">
        <Search size={18} strokeWidth={2} aria-hidden="true" />상품·메뉴 이름 또는 바코드 숫자로 찾기
      </button>
      {/* 첫 화면에서 미리 알린다(2026-12-21 소비자 관점 검토). 찾는 상품이 없어도 앱이 고장 난 것으로 읽히지 않게 하기 위해서다. */}
      <p className="text-center text-xs text-ink-muted">베타라 등록된 상품이 아직 적습니다</p>
      {!ready && (
        <p className="flex flex-wrap items-center justify-between gap-x-4 border-t border-hairline pt-1 text-sm text-ink-secondary">
          <span>음식 사진으로 알아보기 · 준비 중</span>
          <button type="button" onClick={() => openScan('photo')} className="min-h-11 font-semibold text-ink underline underline-offset-4">예시 보기</button>
        </p>
      )}
    </section>
  );
}
