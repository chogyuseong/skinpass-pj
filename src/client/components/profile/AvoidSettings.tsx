/**
 * 프로필의 "피하는 것"(2026-12-28 음식 사진). 고른 것이 재료에 보이면 결과 창 맨 위에 알린다(ui/AvoidNotice.tsx).
 * - 고를 것 7개(shared/engine/avoids.ts의 AVOID_PRESETS)와 직접 쓴 낱말(10자, 10개까지). 저장값은 store의 setAvoids가 tidyAvoids로 다듬는다.
 * - 11번째 낱말이나 이미 더한 낱말은 받지 않고 이유를 알린다. 말없이 무시하면 더해진 줄 안다.
 * - 버튼들은 한 줄에 놓되 flex-wrap과 gap으로 줄을 바꿔 쌓는다. 폭 402px에서 이웃 버튼이 붙었던 일이 있다(2026-12-28).
 * - 알레르기를 대신하지 않는다고 설명에 적는다. 찾지 못했다고 없는 것이 아니다.
 * 확인할 테스트: tests/avoidSettings.test.tsx
 */

import { X } from 'lucide-react';
import { useId, useState } from 'react';
import { AVOID_PRESETS, MAX_AVOID_WORDS, MAX_AVOID_WORD_LENGTH, tidyAvoids, type AvoidId } from '../../../shared/engine/avoids.ts';
import { useSkinPassStore } from '../../store/useSkinPassStore.ts';

export function AvoidSettings() {
  const avoids = useSkinPassStore((s) => s.avoids);
  const setAvoids = useSkinPassStore((s) => s.setAvoids);
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState('');
  const titleId = useId();
  const inputId = useId();
  const toggle = (id: AvoidId) => setAvoids({ ...avoids, presets: avoids.presets.includes(id) ? avoids.presets.filter((p) => p !== id) : [...avoids.presets, id] });
  function add() {
    const word = draft.trim();
    if (!word) return;
    if (avoids.words.length >= MAX_AVOID_WORDS) return setProblem(`낱말은 ${MAX_AVOID_WORDS}개까지 더할 수 있습니다.`);
    // 띄어쓰기·대소문자만 다른 것도 같은 낱말로 본다(tidyAvoids와 같은 규칙).
    if (tidyAvoids({ words: [...avoids.words, word] }).words.length === avoids.words.length) return setProblem('이미 더한 낱말입니다.');
    setAvoids({ ...avoids, words: [...avoids.words, word] });
    setDraft('');
    setProblem('');
  }
  return (
    <section aria-labelledby={titleId} className="card p-5">
      <h2 id={titleId} className="font-semibold">피하는 것</h2>
      <p className="mt-1 text-sm text-ink-secondary">고른 것이 재료에 보이면 결과 맨 위에 알려 드립니다. 찾지 못했다고 없는 것은 아닙니다. 알레르기가 있으면 포장지를 꼭 확인하세요.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {AVOID_PRESETS.map((p) => {
          const on = avoids.presets.includes(p.id);
          return (
            <button key={p.id} type="button" aria-pressed={on} onClick={() => toggle(p.id)}
              className={`min-h-11 rounded-full border px-4 text-sm ${on ? 'border-brand bg-brand font-semibold text-white' : 'border-hairline bg-surface'}`}>{p.label}</button>
          );
        })}
      </div>
      <form className="mt-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <label htmlFor={inputId} className="sr-only">피할 낱말</label>
        <input id={inputId} type="text" value={draft} maxLength={MAX_AVOID_WORD_LENGTH} enterKeyHint="done" autoComplete="off" placeholder="직접 쓰기(예: 고수)"
          aria-describedby={problem ? `${inputId}-problem` : undefined}
          onChange={(e) => { setDraft(e.target.value); setProblem(''); }}
          className="h-11 min-w-[min(100%,10rem)] flex-1 rounded-[var(--radius-control)] border border-hairline bg-surface px-3" />
        <button type="submit" className="btn-secondary min-h-11 px-4 text-sm">더하기</button>
      </form>
      {problem && <p id={`${inputId}-problem`} role="alert" className="mt-2 text-sm text-high">{problem}</p>}
      {avoids.words.length > 0 && (
        <ul aria-label="직접 쓴 낱말" className="mt-3 flex flex-wrap gap-2">
          {avoids.words.map((w) => (
            <li key={w} className="flex items-center rounded-full border border-hairline bg-canvas pl-4 text-sm">
              {w}
              <button type="button" onClick={() => setAvoids({ ...avoids, words: avoids.words.filter((x) => x !== w) })} aria-label={`${w} 지우기`} className="grid size-11 place-items-center">
                <X size={16} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
