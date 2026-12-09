/**
 * 홈 화면 설치 안내. 이미 설치한 앱으로 열었으면 아무것도 보여 주지 않는다.
 * 시작 안내(WelcomeSheet)와 프로필의 "내 데이터"에서 쓴다. 판단은 lib/install.ts가 한다.
 */

import { useEffect, useState } from 'react';
import { installPrompt, isIos, isStandalone, onInstallChange } from '../../lib/install.ts';

export function InstallHint() {
  const [prompt, setPrompt] = useState(installPrompt);
  useEffect(() => onInstallChange(() => setPrompt(installPrompt)), []);
  if (isStandalone()) return null;
  return (
    <div className="rounded-[var(--radius-control)] bg-canvas p-4 text-sm">
      <p className="font-semibold">홈 화면에 추가해 두세요</p>
      <p className="mt-1 text-ink-secondary">
        기록은 이 기기에만 저장됩니다. iPhone Safari는 홈 화면에 추가하지 않은 사이트를 한동안 쓰지 않으면 기록을 지울 수 있습니다.
      </p>
      {prompt ? (
        <button type="button" onClick={() => void prompt()} className="btn-secondary mt-2 h-11 w-full">홈 화면에 추가</button>
      ) : (
        <p className="mt-1 text-ink-secondary">
          {isIos() ? 'Safari 아래쪽의 공유 버튼을 누른 뒤 "홈 화면에 추가"를 고르세요.' : '브라우저 메뉴에서 "홈 화면에 추가"나 "앱 설치"를 고르세요.'}
        </p>
      )}
    </div>
  );
}
