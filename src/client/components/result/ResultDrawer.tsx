/**
 * 아래에서 올라오는 분석 결과. 점수는 저장된 값이 아니라 열 때마다 현재 설정으로 다시 계산한다.
 *
 * 위에서부터 등급, 정보 상태, 차단·시너지 경고, 4축 막대, 대체품, 팁, 기록 버튼 순서다.
 */

import { AlertTriangle, ChevronRight, ShieldAlert, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { BRAND } from '../../../shared/config/brand.ts';
import { dairyVerdict, type Verification } from '../../../shared/engine/dairyVerdict.ts';
import { tryAnalyzeProduct, cleanOnly } from '../../../shared/engine/productAnalysis.ts';
import { AXIS_LIMITS, InsufficientLabelDataError, analyzeFoodSkinLoad, type PersonalTrigger } from '../../../shared/engine/skinLoadEngine.ts';
import { AXIS_KEYS, type AxisKey, type ExtractedFoodPayload, type Product, type SkinLoadResult } from '../../../shared/types/domain.ts';
import { AXIS_LABEL, GRADE } from '../../lib/format.ts';
import { ApiError, reportLabel } from '../../lib/api.ts';
import { todayLoad, useSkinPassStore } from '../../store/useSkinPassStore.ts';
import { ResultPill } from '../ui/ScorePill.tsx';
import { PortionPicker } from '../ui/PortionPicker.tsx';
import { scalePortion, type Portion } from '../../lib/portion.ts';
import { Sheet } from '../ui/Sheet.tsx';

export interface Inspection {
  key: string;
  payload: ExtractedFoodPayload;
  alternatives: Product[];
  sourceNote: string | null;
  freshness: Freshness | null;
  /** 등록된 상품의 검수 정보. 사진에서 읽은 것이면 null */
  product: Verification | null;
  /** 이 상품의 바코드를 비춰서 열었는지 */
  byBarcode: boolean;
}

/** 내장 정보를 먼저 보여준 뒤 서버와 대조한 상태 */
export type Freshness = 'checking' | 'same' | 'updated' | 'saved';

const FRESHNESS_TEXT: Record<Freshness, string> = {
  checking: '최신 정보를 확인하고 있습니다',
  same: '',
  updated: '최신 정보로 바뀌었습니다',
  saved: '최신 정보를 확인하지 못해 저장된 정보로 표시합니다',
};

// 한 축의 막대와 원재료 버튼. 버튼을 누르면 설명이 열린다.
function AxisRow({ axis, result }: { axis: AxisKey; result: SkinLoadResult }) {
  const [open, setOpen] = useState<string | null>(null);
  const matches = result.matches.filter((m) => m.axis === axis);
  const score = result.axes[axis];
  const selected = matches.find((m) => m.term === open);
  const ratio = score / AXIS_LIMITS[axis];
  const color = ratio === 0 ? '' : ratio < 0.4 ? 'bg-moderate' : ratio < 0.7 ? 'bg-caution' : 'bg-high';
  return (
    <li className="py-2">
      <div className="flex items-baseline justify-between">
        <span>{AXIS_LABEL[axis]}</span>
        <span className="text-sm text-ink-secondary"><b className="font-semibold text-ink">{score}</b> / {AXIS_LIMITS[axis]}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-hairline" aria-hidden="true"><div className={`h-full rounded-full ${color}`} style={{ width: `${ratio * 100}%` }} /></div>
      {matches.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-x-2">
          {matches.map((m) => (
            <button key={m.term} type="button" aria-expanded={open === m.term} onClick={() => setOpen(open === m.term ? null : m.term)} className="min-h-11 min-w-11 py-1.5">
              <span className={`block rounded-[var(--radius-chip)] border px-2 py-1 text-sm ${open === m.term ? 'border-brand bg-brand-tint' : 'border-hairline'}`}>{m.term}</span>
            </button>
          ))}
        </div>
      )}
      {selected && <p className="text-sm text-ink-secondary">{selected.explanation}</p>}
    </li>
  );
}

export function ResultDrawer({ inspection, trigger, onClose, onLogged, onProduct }: {
  inspection: Inspection;
  trigger: PersonalTrigger | null;
  onClose: () => void;
  onLogged: (logId: string) => void;
  onProduct: (p: Product) => void;
}) {
  const profile = useSkinPassStore((s) => s.profile);
  const addLog = useSkinPassStore((s) => s.addLog);
  // 기록하면 오늘 합계가 얼마가 되는지 보여 주려고 읽는다.
  const loadToday = useSkinPassStore((s) => todayLoad(s.logs));
  const { payload } = inspection;
  const result = useMemo(() => {
    try {
      return analyzeFoodSkinLoad(payload, profile, trigger);
    } catch (error) {
      if (error instanceof InsufficientLabelDataError) return null;
      throw error;
    }
  }, [payload, profile, trigger]);
  const [reported, setReported] = useState(false);
  const [portion, setPortion] = useState<Portion>(1);
  const [reportMessage, setReportMessage] = useState('');
  // 신고하면 전송 결과와 상관없이 이 화면에서는 검수를 인정하지 않는다.
  const verification = inspection.product && reported ? { ...inspection.product, verifiedOn: null } : inspection.product;
  const judged = result && profile.strictDairyFree ? dairyVerdict(result, verification, { profile, byBarcode: inspection.byBarcode }) : null;
  // 신고로 확인되지 않음이 된 것이면 "확인하지 않은 상품"이 아니라 신고 때문이라고 알린다.
  const verdict = judged && reported && judged.status === 'unverified' ? { ...judged, reason: '포장지와 다르다는 신고가 있어 다시 확인할 때까지 확인되지 않음으로 표시합니다' } : judged;
  const grade = verdict?.status === 'present' ? 'DAIRY_BLOCKED' : result?.grade;
  async function report(barcode: string) {
    setReported(true);
    try {
      await reportLabel(barcode);
      setReportMessage('알려 주셔서 고맙습니다. 다시 확인할 때까지 확인되지 않음으로 표시합니다.');
    } catch (error) {
      setReportMessage(error instanceof ApiError ? error.message : '신고를 보내지 못했습니다.');
    }
  }
  useEffect(() => { navigator.vibrate?.(25); }, [inspection.key, grade]);
  const freshness = inspection.freshness ? FRESHNESS_TEXT[inspection.freshness] : '';

  const close = (
    <button type="button" onClick={onClose} aria-label="결과 닫기" className="-mr-3 -mt-2 grid size-11 shrink-0 place-items-center"><X size={20} strokeWidth={1.5} /></button>
  );
  if (!result || !grade) {
    return (
      <Sheet label="판독 결과" onClose={onClose}>
        <div className="flex justify-between gap-4 p-4 pb-8">
          {/* 원재료가 비어 채점할 수 없어도, 사람이 포장지에서 우유를 확인했다면 그것을 먼저 알린다. */}
          <p>{profile.strictDairyFree && inspection.product?.milkOnLabel === true ? '유제품 차단: 포장지에서 우유 표시를 확인한 상품입니다' : new InsufficientLabelDataError().message}</p>{close}
        </div>
      </Sheet>
    );
  }
  // 차단 모드에서 막히지 않은 상품은 등급 대신 우유 판정을 앞에 보여준다. 초록색은 포장지로 확인한 상품에만 쓴다.
  const g = verdict?.status === 'absent' ? { ...GRADE.CLEAN, label: '우유 표시 없음', summary: '먹기 전에 포장지를 확인하세요' }
    : verdict?.status === 'unverified' ? { label: '확인되지 않음', summary: '포장지를 먼저 확인하세요', text: 'text-ink', line: 'border-hairline' }
    : GRADE[grade];
  // 고른 양만큼 곱한 점수. 기록과 오늘 합계에 쓴다(결과 화면의 큰 점수는 1개 기준).
  const eaten = scalePortion(result, portion);
  // 대체품은 현재 설정으로 다시 채점해 CLEAN만 보여준다.
  const swaps = cleanOnly(inspection.alternatives, profile);
  return (
    <Sheet label={`${payload.productName} 분석 결과`} onClose={onClose}>
      {/* 시안(skinpass.html)의 결과 창: 위에 브랜드와 이름, 그 아래 둥근 점수 상자. 등급 색은 큰 점수, 판정 상자의 테두리와 제목, 아래 항목 막대에만 쓴다.
          판정 상자는 식품 포장지의 알레르기 표시 상자처럼 바탕을 칠하지 않는다(흰 바탕 + 1px 등급 테두리). 설명 글자는 보조 글자색이다(2026-12-17).
          모서리: 바깥 회색 상자(radius-card 16px, 안쪽 여백 16px) 안에 든 판정 상자는 16 - 16 = 0이라 최소값 4px(rounded-sm)로 둔다. */}
      <div className="px-5 pb-4 pt-1">
        <div className="flex items-start justify-between gap-4 border-b border-hairline pb-3">
          <div className="min-w-0">
            {payload.brand && <p className="text-xs font-medium text-ink-muted">{payload.brand}</p>}
            <h2 className="text-lg font-bold">{payload.productName || '이름 없는 상품'}</h2>
            {/* 바코드로 연 결과는 그 숫자를 보여 준다. 숫자를 잘못 입력해 다른 상품이 열렸을 때 포장지와 비교할 수 있다. */}
            {inspection.byBarcode && inspection.product?.barcode && <p className="text-sm text-ink-secondary">바코드 {inspection.product.barcode}</p>}
          </div>
          {close}
        </div>
        <div className="mt-4 flex items-center justify-between gap-4 rounded-[var(--radius-card)] border border-hairline bg-canvas p-4">
          {/* 점수는 피부 부하이며 우유 여부와 다르다. 차단 모드에서 헷갈리지 않도록 이름을 붙인다. */}
          <p className="leading-none">{verdict && <span className="mb-1 block text-xs font-medium text-ink-secondary">피부 부하</span>}<span className={`text-5xl font-bold tracking-[-0.02em] ${g.text}`}>{result.totalScore}</span><span className="ml-1 text-sm font-medium text-ink-secondary">/ 100</span></p>
          <p className={`max-w-[55%] rounded-sm border bg-surface px-3 py-2 ${g.line}`}><span className={`block font-bold ${g.text}`}>{g.label}</span><span className="text-xs text-ink-secondary">{g.summary}</span></p>
        </div>
        {/* 숫자의 뜻을 알려 준다. 축 이름은 lib/format.ts의 AXIS_LABEL과 같게 쓴다. */}
        <p className="mt-3 text-sm text-ink-secondary">피부 부하는 유제품·정제당·정제탄수·산화지방을 더한 점수(0~100)로, 낮을수록 피부 부담이 적습니다. 항목별 배점은 연구로 정해진 값이 아니라 이 앱이 정한 어림값이니 참고로만 보세요.</p>
      </div>
      <p role="status" aria-label="정보 상태" className={freshness ? `border-b border-hairline px-4 py-2 text-sm ${inspection.freshness === 'updated' ? 'font-semibold' : 'text-ink-secondary'}` : 'sr-only'}>{freshness}</p>
      {verdict?.status === 'present' && (
        <p className="flex items-center gap-2 bg-high px-4 py-3 font-semibold text-white">
          <ShieldAlert size={20} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />{verdict.reason}
        </p>
      )}
      {verdict && verdict.status !== 'present' && (
        <div className="border-b border-hairline px-4 py-3 text-sm">
          <p className="font-semibold">{verdict.status === 'absent' ? '확인한 포장지에 우유 표시가 없습니다' : '우유 여부가 확인되지 않았습니다'}</p>
          <p className="mt-1 text-ink-secondary">{verdict.reason}. {verdict.status === 'absent' ? '제조 시기와 공장에 따라 다를 수 있으니 먹기 전에 포장지를 확인하세요.' : '포장지의 알레르기 표시에서 우유를 확인하세요.'}</p>
          {/* "우유 표시 없음"이라는 말을 넣지 않는다. 확인되지 않은 결과에 그 말이 보이지 않는지 tests/client.test.tsx가 확인한다. */}
          {verdict.status === 'unverified' && <p className="mt-1 text-ink-secondary">원재료 글자만으로는 우유를 놓칠 수 있어, 사람이 포장지로 확인한 상품이 아니면 확인되지 않음으로 보여 드립니다.</p>}
        </div>
      )}
      {inspection.product?.barcode && profile.strictDairyFree && (
        <div className="border-b border-hairline px-4 py-1 text-sm" aria-live="polite">
          {reported
            ? <p className="py-2">{reportMessage || '보내고 있습니다'}</p>
            : <button type="button" onClick={() => void report(inspection.product!.barcode!)} className="min-h-11 font-semibold underline underline-offset-4">포장지와 달라요</button>}
        </div>
      )}
      {result.synergyLabel && (
        <p className="flex items-center gap-2 border-b border-hairline px-4 py-3 text-sm">
          <AlertTriangle size={20} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-high" />
          <span><b className="font-semibold">시너지 경고 +{result.synergyPenalty}</b> {result.synergyLabel}</span>
        </p>
      )}
      {result.personalWarning && (
        <p className="border-b border-hairline bg-caution-tint px-4 py-3 text-sm"><b className="font-semibold">내 기록에서</b> {result.personalWarning}</p>
      )}
      {result.hasCrossContaminationDairy && verdict?.status !== 'present' && (
        <p className="border-b border-hairline px-4 py-3 text-sm">우유를 사용한 제품과 같은 시설에서 제조됩니다. 점수에는 포함하지 않았습니다.</p>
      )}
      <ul className="divide-y divide-hairline px-4 py-2" aria-label="항목별 부하">
        {AXIS_KEYS.map((axis) => <AxisRow key={`${inspection.key}-${axis}`} axis={axis} result={result} />)}
      </ul>
      {swaps.length > 0 && (
        <section className="border-t border-hairline pt-4">
          <h3 className="px-4 font-semibold">대신 먹을 부담 낮은 대체품</h3>
          {profile.strictDairyFree && <p className="px-4 pt-1 text-sm text-ink-secondary">포장지로 확인한 상품입니다. 고를 때 바코드를 비추고 포장지를 다시 확인하세요.</p>}
          <ul className="mt-2 divide-y divide-hairline">
            {swaps.map((p) => {
              const r = tryAnalyzeProduct(p, profile);
              return (
                <li key={p.id}>
                  <button type="button" onClick={() => onProduct(p)} className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-2 text-left hover:bg-canvas">
                    <span><span className="block">{p.name}</span><span className="text-sm text-ink-muted">{p.brand}</span></span>
                    <span className="flex items-center gap-2"><ResultPill result={r} product={p} profile={profile} /><ChevronRight size={20} strokeWidth={1.5} aria-hidden="true" /></span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <section className="border-t border-hairline px-4 py-4">
        <h3 className="font-semibold">피부를 위한 작은 습관</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-secondary">{result.mitigationTips.map((tip) => <li key={tip}>{tip}</li>)}</ul>
      </section>
      <p className="space-y-1 border-t border-hairline px-4 py-4 text-xs text-ink-muted">
        {inspection.sourceNote && <span className="block">{inspection.sourceNote}</span>}
        <span className="block">{BRAND.disclaimer}</span>
      </p>
      <div className="sticky bottom-0 border-t border-hairline bg-surface p-4 pb-[calc(16px+env(safe-area-inset-bottom))]">
        <PortionPicker value={portion} onChange={setPortion} />
        <p className="my-2 text-center text-sm text-ink-secondary">
          기록하면 오늘 합계 {loadToday + eaten.totalScore} / {profile.dailyLoadBudget}pt
          {loadToday + eaten.totalScore > profile.dailyLoadBudget && <b className="font-semibold text-high"> · 하루 한도를 넘습니다</b>}
        </p>
        <button type="button" className="btn-primary h-12 w-full"
          onClick={() => { onLogged(addLog({ name: payload.productName || '이름 없는 상품', ...eaten, ...(portion === 1 ? {} : { portion }) })); onClose(); }}>
          오늘 식단에 기록 (+{eaten.totalScore}pt)
        </button>
      </div>
    </Sheet>
  );
}
