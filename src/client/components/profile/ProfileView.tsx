/**
 * 프로필과 설정(피부 타입, 유제품, 피하는 것, 하루 한도, 알림), 기록 내보내기·가져오기·지우기.
 * 피부 사진(lib/skinPhotos.ts, IndexedDB)은 크기 때문에 내보내기 파일에 넣지 않고, 사진이 있으면 그렇다고 알린다.
 * 모든 기록 지우기는 피부 사진도 지운다. 사진을 다 지운 뒤에 지웠다고 알리고, 지우지 못하면 사이트 데이터를 지우라고 알린다.
 */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { clearSkinPhotos, countSkinPhotos } from '../../lib/skinPhotos.ts';
import { BRAND } from '../../../shared/config/brand.ts';
import type { SkinType } from '../../../shared/types/domain.ts';
import { useSkinPassStore } from '../../store/useSkinPassStore.ts';
import { MAX_BACKUP_BYTES, buildBackup, mergeBackup, parseBackup } from '../../lib/backup.ts';
import { InstallHint } from '../onboarding/InstallHint.tsx';
import { AvoidSettings } from './AvoidSettings.tsx';
import { PrivacySheet } from './PrivacySheet.tsx';
import { ReminderSettings } from './ReminderSettings.tsx';
import { disableReminder } from '../../lib/push.ts';
import { Sheet } from '../ui/Sheet.tsx';

const SKIN_TYPES: readonly [SkinType, string][] = [['OILY_ACNE', '지성·여드름'], ['COMBINATION', '복합성'], ['DRY_SENSITIVE', '건성·민감'], ['NORMAL', '중성']];
const BUDGETS = [80, 100, 120] as const;

function Choices<T extends string | number>({ label, options, value, onChange, columns }: {
  label: string; options: readonly (readonly [T, string])[]; value: T; onChange: (v: T) => void; columns: string;
}) {
  return (
    <fieldset className="card p-5">
      <legend className="float-left mb-3 w-full font-semibold">{label}</legend>
      <div className={`clear-both grid gap-px overflow-hidden rounded-[var(--radius-control)] border border-hairline bg-hairline ${columns}`}>
        {options.map(([key, text]) => (
          <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)} className={`min-h-12 px-2 text-sm ${value === key ? 'pop bg-brand font-semibold text-white' : 'bg-surface'}`}>{text}</button>
        ))}
      </div>
    </fieldset>
  );
}

function Switch({ checked, disabled = false, onChange, children }: { checked: boolean; disabled?: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className="flex min-h-16 w-full items-center justify-between gap-4 px-5 py-3 text-left disabled:opacity-50">
      <span>{children}</span>
      <span aria-hidden="true" className={`h-6 w-11 shrink-0 rounded-full border p-0.5 transition-colors duration-200 ${checked ? 'border-brand bg-brand' : 'border-ink-muted bg-surface'}`}>
        <span className={`block size-[18px] rounded-full transition-transform duration-200 ease-out ${checked ? 'translate-x-5 bg-surface' : 'bg-ink-muted'}`} />
      </span>
    </button>
  );
}

export function ProfileView() {
  const { skinType, strictDairyFree, strictCrossContamination, dailyLoadBudget } = useSkinPassStore((s) => s.profile);
  const update = useSkinPassStore((s) => s.updateProfile);
  const reset = useSkinPassStore((s) => s.resetAll);
  const showToast = useSkinPassStore((s) => s.showToast);
  const [privacy, setPrivacy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  function exportFile() {
    const url = URL.createObjectURL(new Blob([buildBackup(useSkinPassStore.getState())], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: 'skinpass-records.json' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  async function importFile(file: File) {
    const incoming = file.size > MAX_BACKUP_BYTES ? null : parseBackup(await file.text().catch(() => ''));
    if (!incoming) return showToast('스킨패스 기록 파일이 아닙니다');
    useSkinPassStore.getState().importSaved((current) => mergeBackup(current, incoming));
    showToast('기록을 가져왔습니다');
  }
  const [confirming, setConfirming] = useState(false);
  const [skinPhotos, setSkinPhotos] = useState(0);
  useEffect(() => { countSkinPhotos().then(setSkinPhotos, () => setSkinPhotos(0)); }, []);
  async function resetEverything() {
    // 알림이 켜져 있으면 서버의 구독도 지운다. 그대로 두면 기록을 지운 뒤에도 알림이 온다.
    if (useSkinPassStore.getState().reminderHour !== null) void disableReminder();
    reset();
    setConfirming(false);
    try {
      await clearSkinPhotos();
      setSkinPhotos(0);
      showToast('모든 기록을 지웠습니다');
    } catch {
      showToast('피부 사진을 지우지 못했습니다. 브라우저의 사이트 데이터를 지워 주세요.', undefined, true);
    }
  }
  return (
    <div className="space-y-4 px-5 py-5 wide:grid wide:grid-cols-2 wide:items-start wide:gap-5 wide:space-y-0">
      <div className="min-w-0 space-y-4">
        <Choices label="피부 타입" options={SKIN_TYPES} value={skinType} onChange={(v) => update({ skinType: v })} columns="grid-cols-2" />
        <section aria-label="유제품 설정" className="card divide-y divide-hairline overflow-hidden">
          <Switch checked={strictDairyFree} onChange={(v) => update({ strictDairyFree: v })}>
            <span className="block font-semibold">유제품 완전 차단</span>
            <span className="text-sm text-ink-secondary">유제품이 조금이라도 확인되면 차단합니다</span>
          </Switch>
          <Switch checked={strictCrossContamination} disabled={!strictDairyFree} onChange={(v) => update({ strictCrossContamination: v })}>
            <span className="block">같은 제조시설 교차오염도 차단</span>
            <span className="text-sm text-ink-secondary">우유를 쓰는 시설에서 만든 상품까지 차단합니다</span>
          </Switch>
        </section>
        {/* 피하는 것은 유제품 설정 바로 아래에 둔다. 결과 창에서 유제품 판정 바로 아래에 알리는 것과 같은 순서다. */}
        <AvoidSettings />
        <Choices label="하루 피부 부하 한도" options={BUDGETS.map((b) => [b, `${b}pt`] as const)} value={dailyLoadBudget} onChange={(v) => update({ dailyLoadBudget: v })} columns="grid-cols-3" />
      </div>
      <div className="min-w-0 space-y-4">
        <ReminderSettings />
        <section className="card p-5">
          <h2 className="font-semibold">내 데이터</h2>
          <p className="mt-1 text-sm text-ink-secondary">설정과 기록은 이 기기에만 저장됩니다. 아침 체크인 알림을 켜면 알림 주소와 받을 시각만 서버에 저장됩니다.</p>
          <div className="mt-3"><InstallHint /></div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" onClick={exportFile} className="btn-secondary min-h-11 text-sm">기록 내보내기</button>
            <button type="button" onClick={() => fileInput.current?.click()} className="btn-secondary min-h-11 text-sm">기록 가져오기</button>
          </div>
          {skinPhotos > 0 && <p className="mt-2 text-sm text-ink-secondary">피부 사진은 내보내기 파일에 들어가지 않습니다.</p>}
          <input ref={fileInput} type="file" accept="application/json,.json" aria-label="기록 파일 선택" tabIndex={-1} className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void importFile(file);
            }} />
          {/* 링크 둘은 한 줄에 두고, 지우기는 늘 따로 한 줄을 쓴다. 전에는 한 줄에 이어 두어 폭 402px(iPhone)에서 지우기 버튼이 링크에 붙었다(2026-12-28). */}
          <div className="mt-2 flex flex-wrap gap-x-4">
            <button type="button" onClick={() => setPrivacy(true)} className="min-h-11 text-sm font-semibold underline underline-offset-4">개인정보 안내</button>
            {/* 쓰인 패키지와 글꼴의 라이선스 전문. scripts/make-licenses.mjs가 만든다(@zxing/library의 Apache-2.0, 글꼴의 OFL은 고지가 필요). */}
            <a href="/licenses.txt" target="_blank" rel="noopener" className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">오픈소스 라이선스</a>
          </div>
          <button type="button" onClick={() => setConfirming(true)} className="btn-secondary mt-3 min-h-11 w-full text-sm text-high">모든 기록 지우기</button>
        </section>
        <p className="px-1 text-xs text-ink-muted">{BRAND.disclaimer}</p>
      </div>
      {privacy && <PrivacySheet onClose={() => setPrivacy(false)} />}
      {confirming && (
        <Sheet label="모든 기록 지우기" onClose={() => setConfirming(false)}>
          <div className="p-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
            <h2 className="text-lg font-semibold">모든 기록을 지울까요</h2>
            <p className="mt-1 text-ink-secondary">설정, 식단 기록, 피부 체크인, 유제품 답, 피부 사진이 지워지며 되돌릴 수 없습니다.</p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {/* 되돌릴 수 없는 동작이므로 처음 포커스는 안전한 쪽(취소)에 둔다(ui/Sheet.tsx가 data-autofocus를 읽는다). */}
              <button type="button" data-autofocus onClick={() => setConfirming(false)} className="btn-secondary h-12">취소</button>
              <button type="button" onClick={() => void resetEverything()} className="h-12 rounded-[var(--radius-control)] bg-high font-semibold text-white">모두 지우기</button>
            </div>
          </div>
        </Sheet>
      )}
    </div>
  );
}
