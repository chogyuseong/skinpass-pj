/**
 * 음식 사진(2026-12-31)과 종류 그림. 이름에 맞는 사진(lib/foodPhoto.ts)이 있으면 사진을, 없으면 아래 그림을 보인다.
 * 사진은 그 브랜드의 제품이 아니라 같은 종류의 음식이고, 저작권이 없는 것만 쓴다(docs/사진출처.md). 앱에 들어 있어 외부로 연결하지 않는다.
 * 사진을 받지 못하면(오프라인 등) 그림으로 돌아간다.
 *
 * 음식 종류 그림(lib/foodKind.ts의 FoodKind). 카페·외식 목록, 홈·검색·예시 목록, 결과 창에서 이름 옆에 붙는다(2026-12-25).
 * 훑어볼 때 종류가 먼저 구분되게 40~48px로 크게 쓴다. 화면 읽기에서는 숨긴다(이름은 버튼 글자가 이미 말한다).
 *
 * 한 벌로 보이게 하는 규칙
 * - 바탕은 모두 같은 brand-tint 원, 윤곽선은 모두 drop-line 같은 굵기(2.2, 48칸 기준).
 * - 칠하는 색은 포장의 물빛(drop)과 음식다운 옅은 색(살구·크림·버터·밀빛·라떼·찻빛) 가운데 두세 가지.
 *   등급 색(초록·파랑·주황·빨강)과 헷갈리지 않게 진한 초록·주황·빨강은 쓰지 않는다. 떡볶이 양념도 옅은 살구빛이다.
 * - 그림은 우유 여부를 말하지 않는다(커피와 라떼는 같은 그림). 상표 모양이나 브랜드 색을 흉내 내지 않는다.
 * - 마시는 것은 이름에 맛이 드러나면 컵·병 안의 색만 맛 색으로 바꾼다(flavor). 그 색도 우유 여부와 상관없다.
 * 확인할 테스트: tests/foodKind.test.ts(종류 정하기), 각 화면 테스트(버튼 이름이 그대로인지)
 */

import { useState, type CSSProperties, type ReactNode } from 'react';
import type { DrinkFlavor, FoodKind } from '../../lib/foodKind.ts';

// 컵 띠와 포장은 물빛, 양념·크림처럼 먹는 부분은 옅은 살구빛이다. 음식에 물빛을 칠하면 먹을 것으로 보이지 않는다(2026-12-31).
const PACK = 'var(--color-drop)';
const SAUCE = '#f4c4ae';
const SAUCE_DEEP = '#e3a088';
const CREAM = '#fff4e2';
const BUTTER = '#f6dc98';
const WHEAT = '#eec897';
const LATTE = '#e4c4a6';
const TEA = '#f0dfbd';
const WHITE = '#ffffff';
const SEAWEED = 'var(--color-drop-line)';
// 마시는 것의 맛 색(lib/foodKind.ts의 DrinkFlavor). 컵·병 안의 색만 바꾼다. 모두 옅은 색이라 등급 색과 헷갈리지 않는다.
// 말차는 등급 초록(clean #1c7350)과 밝기가 크게 다른 옅은 쑥빛이다. 딸기는 컵 띠(drop)보다 노란 기운이 있는 분홍이다.
const FLAVOR_FILL: Record<DrinkFlavor, string> = {
  strawberry: '#f7c3c9', choco: '#c49a82', purple: '#d9c4e4', citrus: '#f9d48a', matcha: '#d5e2b4', grain: '#dcb27c',
};

// 48칸 그림. 윤곽선 색과 굵기는 바깥 <g>가 정한다.
const ART: Record<FoodKind, ReactNode> = {
  coffee: (
    <>
      <path d="M15.5 19.5h17l-1.9 16.2a3 3 0 0 1-3 2.6h-7.2a3 3 0 0 1-3-2.6z" fill="var(--food-drink)" />
      <path d="M16.6 25.5h14.8l-.8 6.5H17.4z" fill={PACK} />
      <path d="M13.5 16.3a1.5 1.5 0 0 1 1.5-1.5h18a1.5 1.5 0 0 1 1.5 1.5v3.2h-21z" fill={WHITE} />
      <path d="M26 14.8l1.5-5" />
    </>
  ),
  tea: (
    <>
      <path d="M13 20h18v9.5a7.5 7.5 0 0 1-7.5 7.5h-3A7.5 7.5 0 0 1 13 29.5z" fill="var(--food-drink)" />
      <path d="M31 22.5h2a3.8 3.8 0 0 1 0 7.6h-2.3" fill="none" />
      <path d="M22 20v-6.5" fill="none" />
      <rect x="19" y="10" width="6" height="5" rx="1" fill={PACK} />
      <path d="M18 26c2 1.2 6 1.2 8 0" fill="none" />
    </>
  ),
  drink: (
    <>
      <path d="M19 11.5h10l1.2 4.5v19.5a2.5 2.5 0 0 1-2.5 2.5h-7.4a2.5 2.5 0 0 1-2.5-2.5V16z" fill="var(--food-drink)" />
      <path d="M17.8 21h12.4v9H17.8z" fill={PACK} />
      <path d="M20.5 8.5h7v3h-7z" fill={BUTTER} />
    </>
  ),
  chicken: (
    <>
      <path d="M20.5 27.5l-6 6" strokeWidth="5" />
      <path d="M20.5 27.5l-6 6" stroke={WHITE} strokeWidth="2" />
      <circle cx="13" cy="33" r="2.6" fill={WHITE} />
      <circle cx="15.2" cy="35.6" r="2.6" fill={WHITE} />
      <path d="M21 28.5c-3.5-3.8-3-10 1.5-13.6c4.3-3.4 10.8-2.4 13.2 2.6c2.2 4.7-.4 10.5-5.6 12.3c-3.2 1.1-6.6.7-9.1-1.3z" fill={BUTTER} />
      <path d="M26.5 17.5c1.6-.6 3.3-.4 4.6.5" fill="none" />
    </>
  ),
  bread: (
    <>
      <path d="M12.5 24.5c0-5.5 5-9 11.5-9s11.5 3.5 11.5 9c0 1.8-1.2 2.9-2.8 3.1v7.4a2 2 0 0 1-2 2H17.3a2 2 0 0 1-2-2v-7.4c-1.6-.2-2.8-1.3-2.8-3.1z" fill={WHEAT} />
      <path d="M19 21.5l2-2.5M23.5 21.5l2-2.5M28 21.5l2-2.5" fill="none" />
    </>
  ),
  donut: (
    <>
      <circle cx="24" cy="24.5" r="12.5" fill={WHEAT} />
      <path d="M13.8 22.5c1-5.4 5.4-9 10.2-9s9.4 3.6 10.3 9c-1.5 1.8-3 .6-4.3 1.9c-1.3 1.3-.4 3.4-2.4 3.9c-1.9.4-2.6-1.4-3.6-1.4s-1.7 1.8-3.6 1.4c-2-.5-1.1-2.6-2.4-3.9c-1.3-1.3-2.8-.1-4.2-1.9z" fill={SAUCE} />
      <circle cx="24" cy="24.5" r="4" fill="var(--color-brand-tint)" />
      <path d="M19 17.5l1.4.8M28 17l-.6 1.4M30.5 21.5l1.3-.3" stroke={WHITE} strokeWidth="1.6" />
    </>
  ),
  cake: (
    <>
      <path d="M12.5 26.5L34 19.5v15a2 2 0 0 1-2 2H14.5a2 2 0 0 1-2-2z" fill={CREAM} />
      <path d="M12.5 26.5L34 19.5v5.2L12.5 31.5z" fill={SAUCE} />
      <path d="M12.5 26.5L27 14.5l7 5" fill={CREAM} />
      <circle cx="27.5" cy="11.8" r="3" fill={SAUCE_DEEP} />
    </>
  ),
  icecream: (
    <>
      <path d="M17.5 24.5h13L24 39.5z" fill={WHEAT} />
      <path d="M20 28l7 3.5M19.5 31.5l5 2.6" fill="none" />
      <path d="M16.5 23.5a7.5 7.5 0 0 1 15 0c0 1.2-.8 1.8-1.8 1.4c-1-.4-1.6 1.4-2.8 1.4s-1.6-1.6-2.9-1.6s-1.7 1.6-2.9 1.6s-1.8-1.8-2.8-1.4c-1 .4-1.8-.2-1.8-1.4z" fill={SAUCE} />
      <path d="M20.5 18.5a4 4 0 0 1 2.6-2" stroke={WHITE} strokeWidth="1.6" fill="none" />
    </>
  ),
  'rice-cake': (
    <>
      <path d="M10.5 25h27a13.5 11 0 0 1-27 0z" fill={WHITE} />
      <path d="M13 25h22c-.6 3.6-5 6.5-11 6.5S13.6 28.6 13 25z" fill={SAUCE_DEEP} />
      <rect x="15" y="18" width="9" height="4.6" rx="2.3" transform="rotate(-12 19.5 20.3)" fill={CREAM} />
      <rect x="24" y="17.5" width="9" height="4.6" rx="2.3" transform="rotate(14 28.5 19.8)" fill={CREAM} />
    </>
  ),
  noodle: (
    <>
      <path d="M17.5 22.5c0-4 2-6 2-9M22.5 22.5c0-4 2-6 2-9M27.5 22.5c0-4-2-6-2-9" fill="none" stroke={SEAWEED} />
      <path d="M31 9.5l-4.5 13M35 10.5l-6.5 12" fill="none" />
      <path d="M10.5 23.5h27a13.5 12 0 0 1-27 0z" fill={WHITE} />
      <path d="M13.5 23.5h21c-.4 1.6-1.6 3-3.4 3.6H17c-1.8-.6-3-2-3.5-3.6z" fill={BUTTER} />
      <path d="M17 31c4.2 1.8 9.8 1.8 14 0" fill="none" stroke={SAUCE_DEEP} />
    </>
  ),
  gimbap: (
    <>
      <circle cx="17.5" cy="26" r="8" fill={SEAWEED} />
      <circle cx="17.5" cy="26" r="5.8" fill={WHITE} stroke="none" />
      <circle cx="16" cy="25" r="1.5" fill={BUTTER} stroke="none" />
      <circle cx="19.2" cy="27.4" r="1.5" fill={SAUCE_DEEP} stroke="none" />
      <circle cx="31" cy="21.5" r="8" fill={SEAWEED} />
      <circle cx="31" cy="21.5" r="5.8" fill={WHITE} stroke="none" />
      <circle cx="29.6" cy="22.6" r="1.5" fill={SAUCE_DEEP} stroke="none" />
      <circle cx="32.6" cy="20.4" r="1.5" fill={BUTTER} stroke="none" />
    </>
  ),
  snack: (
    <>
      <path d="M15.5 12h17l-1.5 3.5 1.5 3.5v15.5l-1.5 3.5h-14L15.5 34.5V19l1.5-3.5z" fill={BUTTER} />
      <circle cx="24" cy="26.5" r="5" fill={PACK} />
      <path d="M15.5 18.5h17" fill="none" />
    </>
  ),
  meal: (
    <>
      <path d="M17 21.5c0-4 3.2-6.5 7-6.5s7 2.5 7 6.5" fill={WHITE} />
      <path d="M10.5 22h27a13.5 12 0 0 1-27 0z" fill={SAUCE} />
      <path d="M15 27c2 1 4 1.5 9 1.5" fill="none" stroke={WHITE} strokeWidth="1.8" />
      <path d="M19 11c-1-1.4 1-2.6 0-4M24.5 11.5c-1-1.4 1-2.6 0-4" fill="none" strokeWidth="1.6" />
    </>
  ),
  etc: (
    <>
      <ellipse cx="25" cy="27" rx="12" ry="9" fill={WHITE} />
      <ellipse cx="25" cy="27" rx="7" ry="5" fill={CREAM} />
      <path d="M11.5 15v6.5a2.5 2.5 0 0 0 5 0V15M14 15v22" fill="none" />
    </>
  ),
};

// 마시는 것의 기본 색(맛을 고르지 않은 때). 커피 컵은 라떼빛, 찻잔은 찻빛, 병은 흰색이다.
const DRINK_BASE: Partial<Record<FoodKind, string>> = { coffee: LATTE, tea: TEA, drink: WHITE };

// 파일 이름이 사진의 이름이다. JS에 섞이지 않게 주소만 받는다(no-inline).
const PHOTOS = import.meta.glob<string>('../../assets/food/*.webp', { eager: true, query: '?url&no-inline', import: 'default' });
export const photoUrl = (key: string): string | undefined => PHOTOS[`../../assets/food/${key}.webp`];

export function FoodIcon({ kind, flavor, photo, size = 44 }: { kind: FoodKind; flavor?: DrinkFlavor; photo?: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  const url = photo && !failed ? photoUrl(photo) : undefined;
  if (url) {
    return <img src={url} alt="" width={size} height={size} loading="lazy" decoding="async" onError={() => setFailed(true)}
      data-food-photo={photo} className="shrink-0 rounded-[28%] bg-brand-tint object-cover" style={{ width: size, height: size }} />;
  }
  const drink = (flavor && FLAVOR_FILL[flavor]) ?? DRINK_BASE[kind];
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true" className="shrink-0" data-food-kind={kind} data-flavor={flavor}
      style={drink ? ({ '--food-drink': drink } as CSSProperties) : undefined}>
      <circle cx="24" cy="24" r="24" fill="var(--color-brand-tint)" />
      <g stroke="var(--color-drop-line)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">{ART[kind]}</g>
    </svg>
  );
}
