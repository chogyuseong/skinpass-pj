/**
 * 앱의 시작점. 오류 보고, 화면 그리기, 서비스 워커 등록을 한다.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { ErrorBoundary } from './components/ui/ErrorBoundary.tsx';
import { reportError, setTabReader } from './lib/errorReport.ts';
import { useSkinPassStore } from './store/useSkinPassStore.ts';
import { trackOpen } from './lib/usage.ts';
// 설치 이벤트는 앱을 불러올 때 한 번만 오므로, 화면을 그리기 전에 받을 준비를 한다.
import './lib/install.ts';
// 글꼴은 앱에 넣어 둔 것을 쓴다(fonts/pretendard/README.md). index.css보다 먼저 불러온다.
import './fonts/pretendard/pretendardvariable-dynamic-subset.css';
import './index.css';

// 오류 보고에 그때 보던 탭을 함께 남긴다(lib/errorReport.ts).
setTabReader(() => useSkinPassStore.getState().tab);
// 오류 객체가 없는 error 이벤트도 있어 이벤트의 파일 위치를 함께 넘긴다.
window.addEventListener('error', (e) => reportError(e.error, 'error', { filename: e.filename, lineno: e.lineno, colno: e.colno }));
window.addEventListener('unhandledrejection', (e) => reportError(e.reason, 'rejection'));
// 하루에 한 번 "열었음"만 센다(lib/usage.ts). 개발 중에는 보내지 않는다.
// 설치한 앱은 다시 불러오지 않고 다음 날 화면으로 돌아오기도 하므로, 보이게 될 때도 확인한다(독립 리뷰 22-3).
trackOpen();
document.addEventListener('visibilitychange', () => { if (!document.hidden) trackOpen(); });

const root = document.getElementById('root');
if (!root) throw new Error('root element missing');

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 300_000, retry: false, refetchOnWindowFocus: false, networkMode: 'always' } } });

createRoot(root).render(
  <StrictMode>
    <ErrorBoundary onError={(error) => reportError(error, 'render')}>
      <QueryClientProvider client={queryClient}><App /></QueryClientProvider>
    </ErrorBoundary>
  </StrictMode>,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => undefined));
  // 새 버전의 서비스 워커가 맡으면 이 창도 새 코드로 다시 연다. 옛 코드가 남아 있으면 새 형식의 기록(예: 2개를 먹은 점수)을
  // 읽지 못해 버릴 수 있다(독립 리뷰 21-6). 보고 있는 화면을 갑자기 바꾸지 않도록 숨겨져 있을 때만 다시 연다.
  // 처음 설치할 때(맡은 서비스 워커가 없던 창)는 다시 열지 않는다.
  if (navigator.serviceWorker.controller) {
    let pending = false;
    const reloadWhenHidden = () => { if (pending && document.hidden) location.reload(); };
    navigator.serviceWorker.addEventListener('controllerchange', () => { pending = true; reloadWhenHidden(); });
    document.addEventListener('visibilitychange', reloadWhenHidden);
  }
}
