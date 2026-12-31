/**
 * 처음 여는 사람에게 보이는 시작 안내. 소개 → 질문 하나 순서다.
 *
 * - 소개 단계(intro): 앱이 무엇인지 말한다. "먹는 것과 내 피부를 함께 봅니다"를 먼저 말하고(2026-12-28 음식 사진, 전에는 유제품 쉬기 8주가 제목이었다),
 *   쉬기는 원하면 해 보는 것으로 적는다. 피부 문제의 이유를 진단하는 앱이 아니라는 것도 함께 적는다.
 *   음식 사진은 서버에 모델이 있을 때만 켜지므로 여기서는 말하지 않는다(준비되지 않은 기능을 된다고 말하지 않는다). 버튼은 "다음" 하나다(질문 창의 "시작하기"와 구분, 2026-12-31). 질문은 아직 묻지 않는다.
 *   홈과 같은 물방울(장식)이 한 방울 받아 차오르며 맞이한다. 휴대폰 높이 667px에서도 버튼이 스크롤 없이 보이게 한다.
 * - 질문 단계: 우유 알레르기가 있거나 우유를 꼭 피해야 하는지 하나만 묻는다. 바로 앞에서 "유제품을 8주 쉬며"를 읽은 사람이 "네"를 고르기 쉬워서
 *   (그러면 차단 모드가 켜져 쉬기 카드가 사라진다) 쉬어 보려면 "아니요"를 고르라고 늘 적어 둔다(2026-12-28 검토). "네"를 고르면 유제품 완전 차단을 켜고, 홈은 쉬기를 권하지 않는다(우유 알레르기가 있는 사람에게
 *   처음 2주에 평소대로 먹으라고 하지 않기 위해서다). "아니요"면 홈에 쉬기 카드가 보인다. 쉬기 시작은 홈에서 따로 고른다.
 *   홈 화면 설치는 여기서 권하지 않고, 기록이 2번 쌓인 뒤 홈에서 권한다(lib/install.ts).
 * - 2026-12-28에 뺀 것: 예시 상품 체험(스캔이 더는 중심이 아니다), 피부 타입 질문(점수에 쓰지 않았다. 프로필에는 남는다).
 *   저장된 피부 타입은 바꾸지 않는다.
 * - 유제품 차단은 기본이 꺼짐이라, 묻지 않으면 우유를 피하려고 설치한 사람이 프로필 탭을 찾아가야 했다.
 * - "알레르기 안전"으로 안내하지 않는다. 차단을 켜도 포장지를 확인하라고 적는다(배포이어하기.md "꼭 지킬 것").
 * - 창을 그냥 닫으면 설정은 그대로 두고 다시 묻지 않는다. 모든 기록을 지우면 다시 묻는다(store의 resetAll).
 * - 이 창이 떠 있는 동안 스캔 화면은 카메라를 켜지 않는다(App.tsx의 paused).
 * 확인할 테스트: tests/onboarding.test.tsx(시작 안내 화면: 소개, 예시 체험, 바로 시작, 질문)
 */

import { CalendarCheck, Lock, Search, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSkinPassStore } from '../../store/useSkinPassStore.ts';
import { Sheet } from '../ui/Sheet.tsx';
import { Logo } from '../ui/Logo.tsx';
import { LoadDrop } from '../ui/LoadDrop.tsx';

// 소개의 세 줄. 앞에 작은 그림을 붙였다(2026-12-25). 2026-12-28 음식 사진에서 찾아보기를 먼저, 쉬기를 고를 수 있는 것으로 바꿨다.
const INTRO_POINTS: readonly [LucideIcon, string][] = [
  [Search, '상품과 카페 메뉴에 유제품, 당류, 기름이 많은지 찾아봅니다'],
  [CalendarCheck, '원하면 유제품을 8주 쉬며 피부 기록을 비교해 볼 수 있습니다'],
  [Lock, '기록은 이 기기에만 저장됩니다'],
];

/** 소개의 장식 물방울. 빈 방울로 시작해 0.7초 뒤 한 방울을 받아 40%쯤 차오른다. 실제 기록과는 상관없다. */
function WelcomeDrop() {
  const [load, setLoad] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => setLoad(40), 700);
    return () => clearTimeout(timer);
  }, []);
  return <LoadDrop load={load} budget={100} dayKey="welcome" decorative size={104} />;
}

export function WelcomeSheet({ intro, onSkipIntro }: { intro: boolean; onSkipIntro: () => void }) {
  const finish = useSkinPassStore((s) => s.finishOnboarding);
  const [dairy, setDairy] = useState<boolean | null>(null);
  const [missing, setMissing] = useState(false);
  const choice = (pressed: boolean) => `min-h-12 px-2 text-sm ${pressed ? 'pop bg-brand font-semibold text-white' : 'bg-surface'}`;
  function start() {
    if (dairy === null) return setMissing(true);
    finish({ strictDairyFree: dairy });
  }
  // 두 단계는 key로 구분한다. 같은 창을 계속 쓰면 소개의 '다음'을 누른 뒤 포커스가 body로 떨어진다(showModal은 창을 열 때만 포커스를 옮긴다).
  if (intro) {
    return (
      <Sheet key="intro" label="스킨패스 시작하기" onClose={() => finish({})}>
        <div className="space-y-4 px-5 pb-[calc(16px+env(safe-area-inset-bottom))] pt-1">
          {/* 처음 보는 사람이 만나는 첫 장면. 홈과 같은 물방울이 잠시 뒤 한 방울 받아 차오르며 맞이한다(장식, 화면 읽기에서는 숨김). */}
          <div className="flex items-center gap-4">
            <WelcomeDrop />
            <h2 className="min-w-0"><Logo large /></h2>
          </div>
          <div>
            <p className="text-lg leading-relaxed">먹는 것과 내 피부를 함께 봅니다</p>
            <p className="mt-1 text-sm text-ink-secondary">먹기 전에 무엇이 들었는지 찾아보고, 아침 피부를 기록합니다. 피부 문제의 이유를 진단하는 앱이 아닙니다.</p>
          </div>
          <ul className="space-y-2.5 text-sm text-ink-secondary">
            {INTRO_POINTS.map(([Icon, text]) => (
              <li key={text} className="flex items-center gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-tint text-brand" aria-hidden="true"><Icon size={16} strokeWidth={2} /></span>
                {text}
              </li>
            ))}
          </ul>
          {/* 처음 찍은 상품이 없을 때 앱이 고장 났다고 여기지 않도록 먼저 알린다. */}
          <p className="rounded-[var(--radius-control)] border border-hairline bg-canvas px-3 py-2.5 text-sm"><b className="font-semibold">베타라 등록된 상품이 아직 적습니다.</b> 없는 상품은 등록을 요청하거나 직접 기록할 수 있습니다.</p>
          <button type="button" onClick={onSkipIntro} className="btn-primary h-12 w-full">다음</button>
        </div>
      </Sheet>
    );
  }
  return (
    <Sheet key="questions" label="스킨패스 시작하기" onClose={() => finish({})}>
      <div className="space-y-5 px-5 pb-[calc(16px+env(safe-area-inset-bottom))] pt-2">
        <div>
          <h2 className="text-lg font-semibold">스킨패스 시작하기</h2>
          <p className="mt-1 text-sm text-ink-secondary">하나만 고르면 됩니다. 프로필에서 언제든 바꿀 수 있습니다.</p>
        </div>
        <fieldset aria-describedby="welcome-dairy-hint">
          <legend className="font-semibold">우유 알레르기가 있거나 우유를 꼭 피해야 하나요?</legend>
          <p id="welcome-dairy-hint" className="mb-2 text-sm text-ink-secondary">유제품을 쉬어 보려는 것이라면 "아니요"를 고르세요.</p>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-control)] border border-hairline bg-hairline">
            <button type="button" aria-pressed={dairy === true} onClick={() => { setDairy(true); setMissing(false); }} className={choice(dairy === true)}>네, 꼭 피해야 해요</button>
            <button type="button" aria-pressed={dairy === false} onClick={() => { setDairy(false); setMissing(false); }} className={choice(dairy === false)}>아니요</button>
          </div>
          {dairy === true && (
            <p className="mt-2 text-sm text-ink-secondary">
              우유가 확인된 상품은 차단하고, 확인하지 못한 상품은 "확인되지 않음"으로 알려 드립니다. 알레르기 안전을 보장하지 않으니 먹기 전에 포장지의 알레르기 표시를 꼭 확인하세요.
            </p>
          )}
          {missing && <p role="alert" className="mt-2 text-sm text-high">우유를 꼭 피해야 하는지 골라 주세요.</p>}
        </fieldset>
        <button type="button" onClick={start} className="btn-primary h-12 w-full">시작하기</button>
      </div>
    </Sheet>
  );
}
