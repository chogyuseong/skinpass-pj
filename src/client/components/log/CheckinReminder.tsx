/**
 * 스캔 화면 위에 띄우는 아침 체크인 안내. 오늘 체크인을 하지 않았을 때만 보인다.
 *
 * 휴대폰 알림(푸시)은 정해진 시각에 보내려면 서버가 필요하고, iPhone은 홈 화면에 설치한 앱에만 보낼 수 있어 아직 쓰지 않는다.
 * 대신 앱을 열었을 때 알린다. 닫으면 앱을 다시 열 때까지 보이지 않는다(store의 checkinReminderHidden, 저장하지 않음).
 * 앱을 처음 시작한 첫날(onboardedOn)에는 아침 체크인을 할 기회가 없었으므로 보이지 않는다.
 * 시작 안내(onboarded)를 마치기 전에도 시작 화면 뒤에 겹쳐 헷갈리므로 보이지 않는다.
 * "체크인하기"는 홈을 연다. 2026-12-28부터 아침 체크인과 유제품 질문이 홈에 있다(전에는 피부 로그).
 * 확인할 테스트: tests/logging.test.tsx의 "아침 체크인 안내"
 */

import { X } from 'lucide-react';
import { dayKey } from '../../lib/format.ts';
import { useToday } from '../../lib/useToday.ts';
import { useSkinPassStore } from '../../store/useSkinPassStore.ts';

export function CheckinReminder() {
  // 켜 둔 채 날짜가 바뀌면 새 오늘로 다시 본다(QA-01, lib/useToday.ts).
  const today = useToday();
  const done = useSkinPassStore((s) => s.checkins.some((c) => dayKey(c.checkedAt) === today));
  const hidden = useSkinPassStore((s) => s.checkinReminderHidden);
  const startedToday = useSkinPassStore((s) => s.onboardedOn === today);
  const onboarded = useSkinPassStore((s) => s.onboarded);
  const hide = useSkinPassStore((s) => s.hideCheckinReminder);
  const setTab = useSkinPassStore((s) => s.setTab);
  if (done || hidden || startedToday || !onboarded) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-2 border-b border-hairline bg-canvas pl-4 text-sm">
      <p className="min-w-[min(100%,8rem)] flex-1 py-2">오늘 아침 피부 체크인을 아직 하지 않았습니다.</p>
      <button type="button" onClick={() => setTab('home')} className="ml-auto min-h-11 shrink-0 px-2 font-semibold underline underline-offset-4">체크인하기</button>
      <button type="button" onClick={hide} aria-label="체크인 안내 닫기" className="grid size-11 shrink-0 place-items-center text-ink-muted"><X size={20} strokeWidth={1.5} /></button>
    </div>
  );
}
