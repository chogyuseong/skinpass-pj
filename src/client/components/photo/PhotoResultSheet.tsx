/**
 * 음식 사진의 결과 창(2026-12-28 음식 사진, 설계 docs/superpowers/specs/2026-12-28-food-photo-design.md 5절).
 * 위에서부터
 *   1. 제목: 음식이 하나면 확신에 따라 "{이름}으로 보입니다 / 같습니다 / 일 수도 있습니다", 여럿이면 "음식 N개를 찾았습니다". 읽지 못한 음식이 있으면 알린다.
 *   2. 피하는 것 상자: 결과 창(ResultDrawer)의 판정 상자와 같은 모양이다. 켜 둔 음식 전체로 유제품을 판정하고(shared/photo/mealAnalysis.ts),
 *      그 아래 내가 피하는 것(ui/AvoidNotice.tsx)과 많이 든 것 한 줄을 둔다.
 *      - 일반 모드: 들어 있는 것으로 보임 / 들어 있을 수도 있음 / 찾지 못함(+ "없다는 뜻이 아닙니다")
 *      - 유제품 완전 차단: "유제품 차단" 아니면 "확인되지 않음"뿐이다. 사진으로는 우유가 없다고 말할 수 없어서다. 초록과 새 움직임이 없다.
 *      - 음식을 모두 빼면 일반 모드는 "넣은 음식이 없습니다"(차단 모드는 확인되지 않음 그대로)이고, 피하는 것과 이유 줄, 칼로리를 그리지 않는다.
 *      - 차단 모드의 이유 줄은 많은 것도 보통인 것도 없으면 "많이 든 것은 찾지 못했습니다"라고 한다. 사진으로는 "많지 않다"고 단정할 수 없다.
 *      상자 아래에 결과 창과 같은 "어림 기준" 안내를 둔다.
 *   3. 칼로리와 영양: 늘 범위(lib/ranges.ts)로 보이고, 목표나 초과를 말하지 않는다. 모르는 음식은 빼고 몇 개인지 알린다.
 *   4. 음식마다: 넣기·빼기, 먹은 양(사진에서 본 양의 배수: 절반·전부·1.5배·2배), "재료 보고 고치기". possible 재료는 꺼진 채 시작하고,
 *      그런 재료가 있으면 결과가 그 답에 달려 있어 처음부터 펼쳐 둔다.
 *   5. 다시 찍기, 직접 기록. 6. 아래 고정: 기록하면 오늘 합계와 "먹었어요". 켠 음식을 하나씩 기록한다(이름 "{이름} (사진)").
 * example이면 예시 화면이라고 맨 위에 알리고, 기록 버튼을 그리지 않는다(실제 사진에 예시 값이 붙는 길이 없다). 사진도 없다.
 * 사진(photo, object URL)은 부르는 쪽(PhotoView.tsx)이 만들고 거둔다. 여기서는 보여 주기만 한다.
 * 확인할 테스트: tests/photoFlow.test.tsx
 */

import { X } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { analyzeMealItem, defaultOn, ingredientsOf, scaleRange, sumRanges } from '../../../shared/photo/mealAnalysis.ts';
import type { MealItem, Nutrient, PhotoReading } from '../../../shared/photo/reading.ts';
import { AXIS_KEYS, type AxisScores } from '../../../shared/types/domain.ts';
import { DAIRY_BLOCKED_MARK } from '../../lib/format.ts';
import { FINDING_MARK } from '../../lib/findings.ts';
import { PHOTO_LOG_SUFFIX, PHOTO_PORTION_LABELS, scalePortion, type Portion } from '../../lib/portion.ts';
import { rangeText } from '../../lib/ranges.ts';
import { otherAxesLine, reasonLine } from '../../lib/reason.ts';
import { keyDate, useToday } from '../../lib/useToday.ts';
import { todayLoad, useSkinPassStore } from '../../store/useSkinPassStore.ts';
import { AvoidNotice } from '../ui/AvoidNotice.tsx';
import { PortionPicker } from '../ui/PortionPicker.tsx';
import { Sheet } from '../ui/Sheet.tsx';

type Meal = Extract<PhotoReading, { kind: 'meal' }>;
interface Choice { included: boolean; portion: Portion; on: string[] }

const NUTRIENT_LABEL: Record<Exclude<Nutrient, 'kcal'>, string> = { carbs: '탄수화물', protein: '단백질', fat: '지방', sugar: '당류' };
const ZERO: AxisScores = { dairy: 0, sugar: 0, carb: 0, fat: 0 };
const NOTHING_MANY = '당류, 흰쌀·밀가루, 기름·지방이 많이 든 것은 찾지 못했습니다';

// 받침이 있으면 "으로", 없거나 ㄹ 받침이면 "로".
function withRo(word: string): string {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  const final = code >= 0 && code <= 11171 ? code % 28 : 0;
  return `${word}${final === 0 || final === 8 ? '로' : '으로'}`;
}

export function mealTitle(items: readonly MealItem[]): string {
  if (items.length !== 1) return `음식 ${items.length}개를 찾았습니다`;
  const { name, confidence } = items[0]!;
  return confidence === 'high' ? `${withRo(name)} 보입니다` : confidence === 'medium' ? `${name} 같습니다` : `${name}일 수도 있습니다`;
}

export function PhotoResultSheet({ reading, photo, example = false, onClose, onRetake, onManual }: {
  reading: Meal;
  /** 찍은 사진의 object URL. 예시면 null. */
  photo: string | null;
  example?: boolean;
  onClose: () => void;
  onRetake?: () => void;
  onManual?: () => void;
}) {
  const profile = useSkinPassStore((s) => s.profile);
  const addLogs = useSkinPassStore((s) => s.addLogs);
  const today = useToday();
  const loadToday = useSkinPassStore((s) => todayLoad(s.logs, keyDate(today)));
  const titleId = useId();
  const [choices, setChoices] = useState<Choice[]>(() => reading.items.map((item) => ({ included: true, portion: 1, on: defaultOn(item) })));
  const change = (i: number, patch: Partial<Choice>) => setChoices((list) => list.map((c, j) => (j === i ? { ...c, ...patch } : c)));

  const view = useMemo(() => {
    const rows = reading.items.map((item, i) => {
      const choice = choices[i]!;
      const analysis = analyzeMealItem(item, new Set(choice.on));
      return { item, choice, analysis, eaten: scalePortion(analysis, choice.portion) };
    });
    const kept = rows.filter((r) => r.choice.included);
    const seen = kept.filter((r) => r.analysis.dairy === 'seen');
    const maybe = kept.filter((r) => r.analysis.dairy === 'maybe');
    const dairy = seen.length > 0 ? 'seen' : maybe.length > 0 ? 'maybe' : 'not_seen';
    const dairyNames = [...new Set((dairy === 'seen' ? seen : maybe).flatMap((r) => r.analysis.dairyNames))];
    const axes = kept.reduce<AxisScores>((a, r) => Object.fromEntries(AXIS_KEYS.map((k) => [k, a[k] + r.eaten.axes[k]])) as AxisScores, { ...ZERO });
    const total = kept.reduce((n, r) => n + r.eaten.totalScore, 0);
    const sum = (n: Nutrient) => sumRanges(kept.map((r) => scaleRange(r.item.nutrition[n], r.choice.portion)));
    const onTexts = kept.flatMap((r) => [r.item.name, ...r.choice.on]);
    const offTexts = kept.flatMap((r) => ingredientsOf(r.item).map((g) => g.name).filter((g) => !r.choice.on.includes(g)));
    return { rows, kept, dairy, dairyNames, axes, total, kcal: sum('kcal'), sum, onTexts, offTexts };
  }, [reading.items, choices]);

  const strict = profile.strictDairyFree;
  const empty = view.kept.length === 0;
  const box = strict
    ? view.dairy === 'seen'
      ? { ...DAIRY_BLOCKED_MARK, note: `사진에서 보인 재료: ${view.dairyNames.join(', ')}` }
      : { label: '확인되지 않음', text: 'text-ink', line: 'border-hairline', note: '사진으로는 우유가 들었는지 확인할 수 없습니다. 파는 곳에 묻거나 포장지를 확인하세요.' }
    : empty
      ? { label: '넣은 음식이 없습니다', ...FINDING_MARK.neutral, note: '' }
      : view.dairy === 'seen'
      ? { label: '유제품이 들어 있는 것으로 보입니다', ...FINDING_MARK.high, note: `보인 재료: ${view.dairyNames.join(', ')}` }
      : view.dairy === 'maybe'
        ? { label: '유제품이 들어 있을 수도 있습니다', ...FINDING_MARK.moderate, note: `들어 있을 수도 있는 재료: ${view.dairyNames.join(', ')}` }
        : { label: '유제품은 찾지 못했습니다', ...FINDING_MARK.neutral, note: '' };

  function save() {
    addLogs(view.kept.map((r) => ({
      name: `${r.item.name}${PHOTO_LOG_SUFFIX}`, axes: r.eaten.axes, totalScore: r.eaten.totalScore,
      ...(r.choice.portion === 1 ? {} : { portion: r.choice.portion }),
      ...(r.item.nutrition.kcal ? { kcal: scaleRange(r.item.nutrition.kcal, r.choice.portion)! } : {}),
    })));
    onClose();
  }

  return (
    <Sheet label="음식 사진 결과" onClose={onClose}>
      <div className="px-5 pb-2 pt-1">
        {example && <p className="mb-3 rounded-[var(--radius-control)] border border-hairline bg-canvas px-3 py-2.5 text-sm font-semibold">예시 화면입니다. 숫자는 보여 드리려고 만든 값입니다.</p>}
        <div className="flex items-start gap-3">
          {photo && <img src={photo} alt="찍은 사진" className="size-16 shrink-0 rounded-[var(--radius-control)] object-cover" />}
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-lg font-bold">{mealTitle(reading.items)}</h2>
            {reading.items.length > 1 && <p className="text-sm text-ink-secondary">{reading.items.map((i) => i.name).join(', ')}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="결과 닫기" className="-mr-3 -mt-2 grid size-11 shrink-0 place-items-center"><X size={20} strokeWidth={1.5} /></button>
        </div>
        {reading.skipped > 0 && <p className="mt-2 text-sm font-semibold">읽지 못한 음식이 {reading.skipped}개 있습니다. 결과에 들어 있지 않습니다.</p>}

        {/* 결과 창(ResultDrawer)의 판정 상자와 같은 모양: 흰 바탕, 2px 테두리, 작은 이름표, 큰 글자 한 문장. */}
        <section aria-label="피하는 것" className={`mt-3 rounded-[var(--radius-card)] border-2 bg-surface px-5 py-4 ${box.line}`}>
          <p className="text-xs font-medium text-ink-secondary">{strict ? '우유 여부' : '피하는 것'}</p>
          <p className={`mt-0.5 text-hero font-bold leading-tight tracking-[-0.02em] ${box.text}`}>{box.label}</p>
          {!strict && !empty && view.dairy === 'not_seen' && <p className="mt-2 font-semibold">없다는 뜻이 아닙니다. 사진에 보이지 않는 재료는 알 수 없습니다.</p>}
          {box.note && <p className="mt-2 text-sm text-ink-secondary">{box.note}</p>}
          {!empty && (
            <>
              <AvoidNotice texts={view.onTexts} maybeTexts={view.offTexts} guessed className="mt-3 border-t border-hairline pt-3" />
              <p className="mt-3 border-t border-hairline pt-3 text-sm text-ink-secondary">{strict ? otherAxesLine({ axes: view.axes }, NOTHING_MANY) : reasonLine({ axes: view.axes })}</p>
            </>
          )}
        </section>
        <p className="mt-3 text-sm text-ink-secondary">많고 적음은 이 앱이 정한 어림 기준이니 참고로만 보세요.</p>

        {!empty && <section aria-labelledby={`${titleId}-kcal`} className="mt-4">
          <h3 id={`${titleId}-kcal`} className="font-semibold">칼로리와 영양</h3>
          {view.kcal.total
            ? <p className="mt-1 text-title font-bold">{rangeText(view.kcal.total, 'kcal')}</p>
            : <p className="mt-1 text-ink-secondary">칼로리를 알 수 없습니다.</p>}
          <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-secondary">
            {(Object.keys(NUTRIENT_LABEL) as (keyof typeof NUTRIENT_LABEL)[]).flatMap((n) => {
              const total = view.sum(n).total;
              return total ? [<li key={n}>{NUTRIENT_LABEL[n]} {rangeText(total, 'g')}</li>] : [];
            })}
          </ul>
          <p className="mt-2 text-sm text-ink-secondary">사진으로 어림한 값입니다. 양과 조리법에 따라 크게 다를 수 있습니다.</p>
          {view.kcal.missing > 0 && <p className="mt-1 text-sm text-ink-secondary">음식 {view.kcal.missing}개는 칼로리를 알 수 없어 뺐습니다.</p>}
        </section>}

        <ul className="mt-4 space-y-3">
          {view.rows.map(({ item, choice }, i) => {
            const all = ingredientsOf(item);
            const anyOff = all.some((g) => !choice.on.includes(g.name));
            const hasPossible = all.some((g) => g.likelihood === 'possible');
            return (
              <li key={`${i}-${item.name}`} role="group" aria-label={item.name} className="rounded-[var(--radius-control)] border border-hairline p-3">
                <label className="flex min-h-11 items-center gap-3">
                  <input type="checkbox" checked={choice.included} onChange={(e) => change(i, { included: e.target.checked })} aria-label={`${item.name} 넣기`} className="size-5 shrink-0 accent-[var(--color-brand)]" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{item.name}</span>
                    {item.portion && <span className="block text-sm text-ink-secondary">사진에서 본 양: {item.portion}</span>}
                  </span>
                </label>
                {choice.included && (
                  <div className="mt-2 space-y-2">
                    <PortionPicker value={choice.portion} onChange={(portion) => change(i, { portion })} labels={PHOTO_PORTION_LABELS} />
                    <details className="text-sm" open={hasPossible}>
                      <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold underline underline-offset-4">재료 보고 고치기</summary>
                      {anyOff && <p className="mb-2 text-ink-secondary">들어 있을 수도 있습니다. 들어 있었으면 누르세요.</p>}
                      <div className="flex flex-wrap gap-2">
                        {all.map((g) => {
                          const on = choice.on.includes(g.name);
                          return (
                            <button key={g.name} type="button" aria-pressed={on}
                              onClick={() => change(i, { on: on ? choice.on.filter((x) => x !== g.name) : [...choice.on, g.name] })}
                              className={`min-h-11 rounded-full border px-4 ${on ? 'border-brand bg-brand font-semibold text-white' : 'border-dashed border-ink-muted bg-surface text-ink-secondary'}`}>{g.name}</button>
                          );
                        })}
                      </div>
                    </details>
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        {!example && (
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
            {onRetake && <button type="button" onClick={onRetake} className="min-h-11 text-sm font-semibold underline underline-offset-4">다시 찍기</button>}
            {onManual && <button type="button" onClick={onManual} className="min-h-11 text-sm font-semibold underline underline-offset-4">찾은 음식이 다르면 직접 기록</button>}
          </div>
        )}
      </div>
      <div className="sticky bottom-0 mt-3 border-t border-hairline bg-surface/95 p-4 pb-[calc(16px+env(safe-area-inset-bottom))] backdrop-blur-sm">
        {example ? (
          <>
            <p className="mb-2 text-center text-sm text-ink-secondary">예시는 기록되지 않습니다</p>
            <button type="button" onClick={onClose} className="btn-secondary h-12 w-full">닫기</button>
          </>
        ) : (
          <>
            <p className="mb-2 text-center text-sm text-ink-secondary">
              기록하면 오늘 합계 {loadToday + view.total} / {profile.dailyLoadBudget}pt
              {loadToday + view.total > profile.dailyLoadBudget && <b className="font-semibold text-high"> · 하루 한도를 넘습니다</b>}
            </p>
            <button type="button" disabled={view.kept.length === 0} onClick={save} className="btn-primary h-12 w-full">먹었어요 (+{view.total}pt)</button>
          </>
        )}
      </div>
    </Sheet>
  );
}
