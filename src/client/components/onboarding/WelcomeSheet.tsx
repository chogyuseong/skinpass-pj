/**
 * 처음 여는 사람에게 보이는 시작 안내. 소개 → (예시 체험) → 질문 순서다.
 *
 * - 소개 단계(intro): 앱이 무엇인지 말하고, 예시 상품 체험이나 바로 시작을 고르게 한다. 질문은 아직 묻지 않는다.
 * - 질문 단계: 유제품을 피해야 하는지와 피부 타입을 묻는다. 홈 화면 설치는 여기서 권하지 않고, 기록이 2번 쌓인 뒤 홈에서 권한다(lib/install.ts).
 * - 예시 체험은 App이 결과 창을 연다. 결과 창을 닫으면 질문 단계가 다시 뜬다(소개를 봤는지는 App의 상태).
 * - 유제품 차단은 기본이 꺼짐이라, 묻지 않으면 우유를 피하려고 설치한 사람이 프로필 탭을 찾아가야 했다.
 * - "알레르기 안전"으로 안내하지 않는다. 차단을 켜도 포장지를 확인하라고 적는다(배포이어하기.md "꼭 지킬 것").
 * - 창을 그냥 닫으면 설정은 그대로 두고 다시 묻지 않는다. 모든 기록을 지우면 다시 묻는다(store의 resetAll).
 * - 이 창이 떠 있는 동안 스캔 화면은 카메라를 켜지 않는다(App.tsx의 paused).
 * 확인할 테스트: tests/onboarding.test.tsx(시작 안내 화면: 소개, 예시 체험, 바로 시작, 질문)
 */

import { useState } from 'react';
import type { SkinType } from '../../../shared/types/domain.ts';
import { useSkinPassStore } from '../../store/useSkinPassStore.ts';
import { Sheet } from '../ui/Sheet.tsx';
import { Logo } from '../ui/Logo.tsx';

const SKIN_TYPES: readonly [SkinType, string][] = [['OILY_ACNE', '지성·여드름'], ['COMBINATION', '복합성'], ['DRY_SENSITIVE', '건성·민감'], ['NORMAL', '중성']];

export function WelcomeSheet({ intro, onTry, onSkipIntro }: { intro: boolean; onTry: () => void; onSkipIntro: () => void }) {
  const finish = useSkinPassStore((s) => s.finishOnboarding);
  const current = useSkinPassStore((s) => s.profile.skinType);
  const [dairy, setDairy] = useState<boolean | null>(null);
  const [skinType, setSkinType] = useState<SkinType>(current);
  const [missing, setMissing] = useState(false);
  const choice = (pressed: boolean) => `min-h-12 px-2 text-sm ${pressed ? 'bg-ink font-semibold text-white' : 'bg-surface'}`;
  function start() {
    if (dairy === null) return setMissing(true);
    finish({ strictDairyFree: dairy, skinType });
  }
  // 두 단계는 key로 구분한다. 같은 창을 계속 쓰면 '바로 시작하기'를 누른 뒤 포커스가 body로 떨어진다(showModal은 창을 열 때만 포커스를 옮긴다).
  if (intro) {
    return (
      <Sheet key="intro" label="스킨패스 시작하기" onClose={() => finish({})}>
        <div className="space-y-5 p-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
          <div className="pt-2">
            <h2><Logo large /></h2>
            <p className="mt-3 text-lg leading-relaxed">먹기 전에 바코드를 찍으면, 피부에 부담이 될 수 있는 정도를 낮음·보통·높음으로 보여 드립니다.</p>
          </div>
          <ul className="list-disc space-y-2 pl-5 text-sm text-ink-secondary marker:text-brand">
            <li>우유·당·기름 성분을 원재료에서 찾아 알려 드립니다</li>
            <li>카페·외식 메뉴도 찾아볼 수 있습니다</li>
            <li>기록은 이 기기에만 저장됩니다</li>
          </ul>
          {/* 처음 찍은 상품이 없을 때 앱이 고장 났다고 여기지 않도록 먼저 알린다. */}
          <p className="rounded-[var(--radius-control)] border border-hairline bg-canvas px-3 py-2.5 text-sm"><b className="font-semibold">베타라 등록된 상품이 아직 적습니다.</b> 없는 상품은 등록을 요청하거나 직접 기록할 수 있습니다.</p>
          <button type="button" onClick={onTry} className="btn-primary h-12 w-full">예시 상품으로 체험하기</button>
          <button type="button" onClick={onSkipIntro} className="mx-auto block min-h-11 px-4 text-sm font-semibold text-ink-secondary underline underline-offset-4">바로 시작하기</button>
        </div>
      </Sheet>
    );
  }
  return (
    <Sheet key="questions" label="스킨패스 시작하기" onClose={() => finish({})}>
      <div className="space-y-5 p-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
        <div>
          <h2 className="text-lg font-semibold">스킨패스 시작하기</h2>
          <p className="mt-1 text-sm text-ink-secondary">두 가지만 고르면 됩니다. 프로필에서 언제든 바꿀 수 있습니다.</p>
        </div>
        <fieldset>
          <legend className="mb-2 font-semibold">우유(유제품)를 피해야 하나요?</legend>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-control)] border border-hairline bg-hairline">
            <button type="button" aria-pressed={dairy === true} onClick={() => { setDairy(true); setMissing(false); }} className={choice(dairy === true)}>네, 우유를 피해요</button>
            <button type="button" aria-pressed={dairy === false} onClick={() => { setDairy(false); setMissing(false); }} className={choice(dairy === false)}>아니요</button>
          </div>
          {dairy === true && (
            <p className="mt-2 text-sm text-ink-secondary">
              우유가 확인된 상품은 차단하고, 확인하지 못한 상품은 "확인되지 않음"으로 알려 드립니다. 알레르기 안전을 보장하지 않으니 먹기 전에 포장지의 알레르기 표시를 꼭 확인하세요.
            </p>
          )}
          {missing && <p role="alert" className="mt-2 text-sm text-high">우유를 피해야 하는지 골라 주세요.</p>}
        </fieldset>
        <fieldset>
          <legend className="mb-2 font-semibold">피부 타입</legend>
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[var(--radius-control)] border border-hairline bg-hairline">
            {SKIN_TYPES.map(([key, text]) => (
              <button key={key} type="button" aria-pressed={skinType === key} onClick={() => setSkinType(key)} className={choice(skinType === key)}>{text}</button>
            ))}
          </div>
          <p className="mt-2 text-sm text-ink-secondary">지금은 안내 문구에만 쓰고, 점수에는 쓰지 않습니다.</p>
        </fieldset>
        <button type="button" onClick={start} className="btn-primary h-12 w-full">시작하기</button>
      </div>
    </Sheet>
  );
}
