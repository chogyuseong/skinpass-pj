/**
 * 프로필의 "아침 체크인 알림" 설정. 시각을 고르고 켜면 lib/push.ts가 허락을 받아 구독한다.
 * 쓸 수 없는 브라우저와 iPhone의 홈 화면 앱이 아닌 경우에는 이유를 알린다. 확인할 테스트: tests/pushClient.test.tsx
 */

import { useState } from 'react';
import { REMINDER_HOURS, disableReminder, enableReminder, pushSupport } from '../../lib/push.ts';
import { useSkinPassStore } from '../../store/useSkinPassStore.ts';

export function ReminderSettings() {
  const saved = useSkinPassStore((s) => s.reminderHour);
  const [hour, setHour] = useState<number>(saved ?? 8);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const support = pushSupport();
  async function apply(on: boolean, at = hour) {
    setBusy(true);
    setError('');
    try {
      if (on) await enableReminder(at);
      else await disableReminder();
    } catch (e) {
      setError(e instanceof Error ? e.message : '알림을 설정하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="아침 체크인 알림" className="card p-5">
      <h2 className="font-semibold">아침 체크인 알림</h2>
      {support === 'unsupported' && <p className="mt-1 text-sm text-ink-secondary">이 브라우저에서는 알림을 받을 수 없습니다. 앱을 열면 스캔 화면에서 체크인을 알려 드립니다.</p>}
      {support === 'install-first' && <p className="mt-1 text-sm text-ink-secondary">iPhone에서는 홈 화면에 추가한 앱에서만 알림을 받을 수 있습니다. 먼저 홈 화면에 추가한 뒤 그 앱에서 켜 주세요.</p>}
      {support === 'ok' && (
        <>
          <div role="group" aria-label="알림 시각" className="mt-3 grid grid-cols-4 gap-px overflow-hidden rounded-[var(--radius-control)] border border-hairline bg-hairline">
            {REMINDER_HOURS.map((h) => (
              <button key={h} type="button" aria-pressed={hour === h} disabled={busy}
                onClick={() => { setHour(h); if (saved !== null) void apply(true, h); }}
                className={`min-h-11 text-sm disabled:opacity-50 ${hour === h ? 'pop bg-brand font-semibold text-white' : 'bg-surface'}`}>{h}시</button>
            ))}
          </div>
          <button type="button" role="switch" aria-checked={saved !== null} disabled={busy} onClick={() => void apply(saved === null)}
            className="mt-2 flex min-h-14 w-full items-center justify-between gap-4 text-left disabled:opacity-50">
            <span><span className="block">아침 체크인 알림 받기</span><span className="text-sm text-ink-secondary">{saved !== null ? `매일 ${saved}시에 알려 드립니다` : '꺼져 있습니다'}</span></span>
            <span aria-hidden="true" className={`h-6 w-11 shrink-0 rounded-full border p-0.5 ${saved !== null ? 'border-brand bg-brand' : 'border-ink-muted bg-surface'}`}>
              <span className={`block size-[18px] rounded-full transition-transform ${saved !== null ? 'translate-x-5 bg-surface' : 'bg-ink-muted'}`} />
            </span>
          </button>
          {error && <p role="alert" className="mt-1 text-sm text-high">{error}</p>}
          <p className="mt-1 text-xs text-ink-muted">알림을 보내려고 알림 주소와 받을 시각만 서버에 저장합니다. 끄면 지웁니다.</p>
        </>
      )}
    </section>
  );
}
