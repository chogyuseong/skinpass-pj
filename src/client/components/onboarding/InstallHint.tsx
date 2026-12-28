/**
 * 홈 화면 설치 안내. 이미 설치한 앱으로 열었으면 아무것도 보여 주지 않는다.
 * 프로필의 "내 데이터"와, 기록이 2번 쌓인 뒤 홈(components/home/HomeView.tsx)에서 쓴다. 판단은 lib/install.ts가 한다.
 * onDismiss를 주면 닫기 버튼을 보이고, 설치 창을 띄운 뒤에도 부른다(홈에서 한 번만 권하려고).
 */

import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { installPrompt, isIos, isStandalone, onInstallChange } from '../../lib/install.ts';

export function InstallHint({ onDismiss }: { onDismiss?: () => void } = {}) {
  const [prompt, setPrompt] = useState(installPrompt);
  useEffect(() => onInstallChange(() => setPrompt(installPrompt)), []);
  if (isStandalone()) return null;
  return (
    <div className="rounded-[var(--radius-control)] bg-canvas p-4 text-sm">
      <div className="flex items-start justify-between gap-2">
        <p className="font-semibold">홈 화면에 추가해 두세요</p>
        {onDismiss && (
          <button type="button" onClick={onDismiss} aria-label="설치 안내 닫기" className="-mr-3 -mt-3 grid size-11 shrink-0 place-items-center"><X size={18} strokeWidth={1.5} /></button>
        )}
      </div>
      <p className="mt-1 text-ink-secondary">
        기록은 이 기기에만 저장됩니다. iPhone Safari는 홈 화면에 추가하지 않은 사이트를 한동안 쓰지 않으면 기록을 지울 수 있습니다.
      </p>
      {prompt ? (
        <button type="button" onClick={() => void prompt().then(() => onDismiss?.())} className="btn-secondary mt-2 h-11 w-full">홈 화면에 추가</button>
      ) : (
        <p className="mt-1 text-ink-secondary">
          {isIos() ? 'Safari의 공유 버튼을 누른 뒤 "홈 화면에 추가"를 고르세요. 공유 버튼이 안 보이면 ••• 버튼을 먼저 눌러 보세요.' : '브라우저 메뉴에서 "홈 화면에 추가"나 "앱 설치"를 고르세요.'}
        </p>
      )}
    </div>
  );
}
