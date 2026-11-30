/**
 * 화면을 그리다 오류가 나면 빈 화면 대신 복구 안내를 보여준다. 기록은 지우지 않는다.
 */

import { Component, type ReactNode } from 'react';

export class ErrorBoundary extends Component<{ children: ReactNode; onError: (error: unknown) => void }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override componentDidCatch(error: unknown) { this.props.onError(error); }
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main role="alert" className="mx-auto flex min-h-dvh max-w-[480px] flex-col justify-center border-hairline bg-surface p-6 sm:border-x">
        <h1 className="text-xl font-semibold">화면을 표시하지 못했습니다</h1>
        <p className="mt-2 text-ink-secondary">기록은 이 기기에 그대로 남아 있습니다. 다시 열어 주세요.</p>
        <button type="button" onClick={() => location.reload()} className="mt-6 h-12 bg-ink font-semibold text-white">다시 열기</button>
      </main>
    );
  }
}
