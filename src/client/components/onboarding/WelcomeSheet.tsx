/**
 * 처음 여는 사람에게 묻는 시작 안내. 유제품을 피해야 하는지와 피부 타입을 묻고, 홈 화면 설치를 권한다.
 *
 * - 유제품 차단은 기본이 꺼짐이라, 묻지 않으면 우유를 피하려고 설치한 사람이 프로필 탭을 찾아가야 했다.
 * - "알레르기 안전"으로 안내하지 않는다. 차단을 켜도 포장지를 확인하라고 적는다(배포이어하기.md 7절).
 * - 창을 그냥 닫으면 설정은 그대로 두고 다시 묻지 않는다. 모든 기록을 지우면 다시 묻는다(store의 resetAll).
 * - 이 창이 떠 있는 동안 스캔 화면은 카메라를 켜지 않는다(App.tsx의 paused).
 * 확인할 테스트: tests/onboarding.test.tsx
 */

import { useState } from 'react';
import type { SkinType } from '../../../shared/types/domain.ts';
import { useSkinPassStore } from '../../store/useSkinPassStore.ts';
import { Sheet } from '../ui/Sheet.tsx';
import { InstallHint } from './InstallHint.tsx';

const SKIN_TYPES: readonly [SkinType, string][] = [['OILY_ACNE', '지성·여드름'], ['COMBINATION', '복합성'], ['DRY_SENSITIVE', '건성·민감'], ['NORMAL', '중성']];

export function WelcomeSheet() {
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
  return (
    <Sheet label="스킨패스 시작하기" onClose={() => finish({})}>
      <div className="space-y-5 p-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
        <div>
          <h2 className="text-lg font-semibold">스킨패스 시작하기</h2>
          <p className="mt-1 text-sm text-ink-secondary">두 가지만 고르면 됩니다. 프로필에서 언제든 바꿀 수 있습니다.</p>
        </div>
        <fieldset>
          <legend className="mb-2 font-semibold">우유(유제품)를 피해야 하나요?</legend>
          <div className="grid grid-cols-2 gap-px border border-hairline bg-hairline">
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
          <div className="grid grid-cols-2 gap-px border border-hairline bg-hairline">
            {SKIN_TYPES.map(([key, text]) => (
              <button key={key} type="button" aria-pressed={skinType === key} onClick={() => setSkinType(key)} className={choice(skinType === key)}>{text}</button>
            ))}
          </div>
          <p className="mt-2 text-sm text-ink-secondary">지금은 안내 문구에만 쓰고, 점수에는 쓰지 않습니다.</p>
        </fieldset>
        <InstallHint />
        <button type="button" onClick={start} className="h-12 w-full bg-ink font-semibold text-white">시작하기</button>
      </div>
    </Sheet>
  );
}
