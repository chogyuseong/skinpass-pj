/**
 * 홈 화면 설치 안내에 쓰는 보조 함수.
 *
 * 기록은 이 기기에만 저장된다. iPhone Safari는 홈 화면에 추가하지 않은 사이트를 한동안 쓰지 않으면 저장된 값을 지울 수 있어,
 * 설치를 권한다. 함께 고칠 곳: components/onboarding/InstallHint.tsx. 확인할 테스트: tests/onboarding.test.tsx
 * 권하는 시점: 처음 열 때가 아니라 식단 기록이 2번 쌓인 뒤 홈에서 한 번 권한다(components/home/HomeView.tsx). 쓸모를 느끼기 전에는 설치할 이유가 약하기 때문이다.
 * 프로필의 "내 데이터"에는 늘 있다.
 */

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
}

// Chrome·삼성 인터넷이 앱을 처음 불러올 때 한 번 보내는 설치 이벤트. 나중에 버튼으로 쓰려고 잡아 둔다.
let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    listeners.forEach((l) => l());
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    listeners.forEach((l) => l());
  });
}

/** 홈 화면에 설치한 앱으로 열었는지 */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches);
}

/** iPhone·iPad인지. iPad는 데스크톱처럼 보이므로 터치 지원으로 함께 본다. */
export function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
}

/** 브라우저가 설치 창을 띄울 수 있으면 그 함수를, 아니면 null을 돌려준다. */
export function installPrompt(): (() => Promise<void>) | null {
  const event = deferred;
  return event ? async () => { await event.prompt(); deferred = null; listeners.forEach((l) => l()); } : null;
}

/** 설치 가능 여부가 바뀔 때 알림을 받는다. */
export function onInstallChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
