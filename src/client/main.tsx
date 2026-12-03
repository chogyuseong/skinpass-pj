/**
 * 앱의 시작점. 오류 보고, 화면 그리기, 서비스 워커 등록을 한다.
 */

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { ErrorBoundary } from './components/ui/ErrorBoundary.tsx';
import { reportError } from './lib/errorReport.ts';
// 설치 이벤트는 앱을 불러올 때 한 번만 오므로, 화면을 그리기 전에 받을 준비를 한다.
import './lib/install.ts';
import './index.css';

window.addEventListener('error', (e) => reportError(e.error));
window.addEventListener('unhandledrejection', (e) => reportError(e.reason));

const root = document.getElementById('root');
if (!root) throw new Error('root element missing');

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 300_000, retry: false, refetchOnWindowFocus: false, networkMode: 'always' } } });

createRoot(root).render(
  <StrictMode>
    <ErrorBoundary onError={reportError}>
      <QueryClientProvider client={queryClient}><App /></QueryClientProvider>
    </ErrorBoundary>
  </StrictMode>,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => undefined));
}
