/**
 * 아래에서 올라오는 분석 결과. 점수는 저장된 값이 아니라 열 때마다 현재 설정으로 다시 계산한다.
 *
 * 위에서부터 판정 상자(일반 모드는 많이 든 성분의 문장, 차단 모드는 우유 판정), 내가 피하는 것(ui/AvoidNotice.tsx, 고른 것이 있을 때만), 어림 기준 안내와 "피부 부하란?"(접힘), 정보 상태, 차단·함께 많음 안내, 4축 막대,
 * 점수 자세히 보기(접힘), 대체품, 팁, 기록 버튼 순서다. 2026-12-25에 구분선 대신 여백과 묶음으로 나눴다.
 * 2026-12-28부터 "부담 낮음" 같은 등급 이름을 보이지 않는다. 건강한 식품이라는 말로 읽혔다. 일반 모드의 큰 글자는 이유 한 줄(lib/reason.ts)이고,
 * 유제품을 못 찾았으면 "없다는 뜻이 아니"라고 함께 적는다.
 * 우유 판정 글자, 차단 띠, "확인되지 않음" 안내는 글자 크기와 자리를 그대로 두고 움직임을 주지 않는다(바로 보인다).
 *
 * 배점에 출처가 없어(docs/scoring-rationale.md) 숫자가 측정값처럼 읽히지 않게, 겉에는 문장과 "찾지 못함·없음·적음·보통·많음"만 보이고
 * 정확한 숫자는 "점수 자세히 보기" 안에만 둔다(2026-12-21). 기록 버튼과 오늘 합계는 하루 한도가 pt라서 숫자로 남긴다.
 * 2027-01-01(QA-18, QA-19): 앞 3개 밖에만 있는 흰쌀·밀가루는 "들어 있음"(회색 막대), 점수 없는 앞쪽 기름은 "앞쪽에 있음"이다.
 * 큰 문장(lib/reason.ts), 목록 표시(lib/findings.ts), 막대(lib/format.ts의 axisLevel)가 같은 함수로 정해 서로 어긋나지 않는다.
 */

import { AlertTriangle, ChevronRight, ShieldAlert, X } from 'lucide-react';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { BRAND } from '../../../shared/config/brand.ts';
import { dairyVerdict, type Verification } from '../../../shared/engine/dairyVerdict.ts';
import { tryAnalyzeProduct, cleanOnly } from '../../../shared/engine/productAnalysis.ts';
import { AXIS_LIMITS, InsufficientLabelDataError, analyzeFoodSkinLoad, type PersonalTrigger } from '../../../shared/engine/skinLoadEngine.ts';
import { AXIS_KEYS, type AxisKey, type ExtractedFoodPayload, type Product, type SkinLoadResult } from '../../../shared/types/domain.ts';
import { AXIS_LABEL, CLEAN_MARK, DAIRY_BLOCKED_MARK, axisLevel } from '../../lib/format.ts';
import { FINDING_MARK, carbOnlyLater, finding, frontFatNames, productHasDairy } from '../../lib/findings.ts';
import { evidenceLine, otherAxesLine, reasonLine } from '../../lib/reason.ts';
import { foodArt } from '../../lib/foodKind.ts';
import { FoodIcon } from '../ui/FoodIcon.tsx';
import { AvoidNotice, labelTexts } from '../ui/AvoidNotice.tsx';
import { ApiError, reportLabel } from '../../lib/api.ts';
import { todayLoad, useSkinPassStore } from '../../store/useSkinPassStore.ts';
import { keyDate, useToday } from '../../lib/useToday.ts';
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
  /** 등록된 상품의 분류. 제목 옆 그림(ui/FoodIcon.tsx)을 고르는 데만 쓴다. 사진에서 읽은 것이면 없다(이름으로 고른다). */
  category?: string;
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
// milkAbsent: 차단 모드에서 포장지로 우유 표시 없음을 확인한 상품. 이때만 유제품 0점을 "없음"이라고 적는다. 아니면 우유가 없다는 말로 읽혀 "찾지 못함"이다.
// sugarGrams: 영양성분표의 당류. 0이면 당류가 없다는 근거이고, 0보다 크면 점수가 0이어도 들어 있는 것이다.
// order: 위에서 몇 번째인지. 일반 모드에서 막대가 80ms씩 늦게 차오른다(.fill-x). 차단 모드(still)에서는 움직이지 않는다.
function AxisRow({ axis, result, milkAbsent, sugarGrams, order, still }: { axis: AxisKey; result: SkinLoadResult; milkAbsent: boolean; sugarGrams: number | null; order: number; still: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const matches = result.matches.filter((m) => m.axis === axis);
  const score = result.axes[axis];
  const selected = matches.find((m) => m.term === open);
  const ratio = score / AXIS_LIMITS[axis];
  const zero = matches.length > 0 || (axis === 'sugar' && sugarGrams !== null && sugarGrams > 0) ? 'some'
    : (axis === 'sugar' && sugarGrams === 0) || (axis === 'dairy' && milkAbsent) ? 'none' : 'unknown';
  const note = axis === 'carb' && carbOnlyLater(result.axes, result.matches) ? 'later' : axis === 'fat' && frontFatNames(result.axes, result.matches).length > 0 ? 'front' : undefined;
  const level = axisLevel(ratio, zero, note);
  return (
    <li className="py-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span>{AXIS_LABEL[axis]}</span>
        <span className="text-sm font-semibold">{level.label}</span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-brand-tint" aria-hidden="true">
        <div className={`h-full rounded-full ${level.bar} ${still ? '' : 'fill-x'}`} style={{ width: `${Math.max(ratio * 100, level.bar ? 4 : 0)}%`, '--d': `${order * 80}ms` } as CSSProperties} />
      </div>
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

/** 정확한 점수. 접어 두어, 궁금한 사람만 어림값이라는 설명과 함께 보게 한다. */
function ScoreDetails({ result }: { result: SkinLoadResult }) {
  const rows: [string, string][] = AXIS_KEYS.map((axis) => [AXIS_LABEL[axis], `${result.axes[axis]} / ${AXIS_LIMITS[axis]}`]);
  if (result.synergyPenalty > 0) rows.push(['유제품과 당이 함께 많음', `+${result.synergyPenalty}`]);
  return (
    <details className="mx-5 mt-2 rounded-[var(--radius-control)] bg-canvas px-4 text-sm">
      <summary className="flex min-h-11 cursor-pointer items-center underline underline-offset-4">점수 자세히 보기</summary>
      <dl className="pb-2">
        {[...rows, ['총점', `${result.totalScore} / 100`] as const].map(([name, value]) => (
          <div key={name} className="flex flex-wrap justify-between gap-x-3 py-1 last:mt-1 last:border-t last:border-hairline last:pt-2 last:font-semibold"><dt>{name}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      <p className="pb-4 text-ink-secondary">1개를 먹었을 때의 점수이고, 총점은 100에서 자릅니다. 항목별 배점은 연구로 정해진 값이 아니라 이 앱이 정한 어림값이니 참고로만 보세요.</p>
    </details>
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
  // 기록하면 오늘 합계가 얼마가 되는지 보여 주려고 읽는다. 켜 둔 채 날짜가 바뀌면 새 오늘로 센다(QA-01).
  const today = useToday();
  const loadToday = useSkinPassStore((s) => todayLoad(s.logs, keyDate(today)));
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
  // 일반 모드: 유제품 점수가 있거나 사람이 포장지에서 우유를 확인했으면 유제품이 있다(목록의 표시와 같은 기준, lib/findings.ts).
  const hasDairy = productHasDairy(result.axes, inspection.product);
  // 차단 모드는 우유 판정을, 일반 모드는 많이 든 성분의 문장을 크게 보인다. 초록색은 포장지로 확인한 상품에만 쓴다.
  // 많이 든 것이 없어도 회색이다. 초록이면 먹어도 된다는 말로 읽힌다.
  const g = verdict?.status === 'absent' ? { ...CLEAN_MARK, label: '우유 표시 없음', summary: '먹기 전에 포장지를 확인하세요' }
    : verdict?.status === 'unverified' ? { label: '확인되지 않음', summary: '포장지를 먼저 확인하세요', text: 'text-ink', line: 'border-hairline' }
    : verdict ? DAIRY_BLOCKED_MARK
    : { label: reasonLine(result), summary: '많이 든 성분을 보여 드립니다. 건강한 식품인지 알려 주는 결과가 아닙니다.', ...FINDING_MARK[finding(result.axes, hasDairy, result.matches).tone] };
  // 고른 양만큼 곱한 점수. 기록과 오늘 합계에 쓴다(결과 화면의 등급은 1개 기준).
  const eaten = scalePortion(result, portion);
  const evidence = verdict ? null : evidenceLine(result);
  // 대체품은 현재 설정으로 다시 채점해 CLEAN만 보여준다.
  const swaps = cleanOnly(inspection.alternatives, profile);
  return (
    <Sheet label={`${payload.productName} 분석 결과`} onClose={onClose}>
      {/* 위에 브랜드와 이름, 그 아래 둥근 판정 상자(처음 모양은 시안 skinpass.html에서 왔다). 등급 색은 판정 상자의 테두리와 제목, 아래 항목 막대에만 쓴다.
          판정 상자는 식품 포장지의 알레르기 표시 상자처럼 바탕을 칠하지 않는다(흰 바탕 + 등급 테두리).
          상자 안의 큰 글자는 하나뿐이다: 일반 모드는 많이 든 성분의 문장(2026-12-28 전에는 피부 부하 등급), 차단 모드는 우유 판정(2026-12-21에 큰 숫자와 옆 상자를 합침).
          글자 위계: 작은 이름표 → 큰 글자 → (일반 모드, 유제품을 못 찾았을 때) 굵은 안내 → 보조 글자의 요약. */}
      <div className="px-5 pb-2 pt-1">
        <div className="flex items-start gap-3">
          <FoodIcon {...foodArt({ name: payload.productName, category: inspection.category ?? '', ...(payload.brand ? { brand: payload.brand } : {}) })} size={48} />
          <div className="min-w-0 flex-1">
            {payload.brand && <p className="text-xs font-medium text-ink-muted">{payload.brand}</p>}
            <h2 className="text-lg font-bold">{payload.productName || '이름 없는 상품'}</h2>
            {/* 바코드로 연 결과는 그 숫자를 보여 준다. 숫자를 잘못 입력해 다른 상품이 열렸을 때 포장지와 비교할 수 있다. */}
            {inspection.byBarcode && inspection.product?.barcode && <p className="text-sm text-ink-secondary">바코드 {inspection.product.barcode}</p>}
          </div>
          {close}
        </div>
        <div className={`mt-3 rounded-[var(--radius-card)] border-2 bg-surface px-5 py-4 ${g.line}`}>
          <p className="text-xs font-medium text-ink-secondary">{verdict ? '우유 여부' : '많이 든 성분'}</p>
          {/* 이유 한 줄(큰 글자)은 일반 모드에만 보인다. 차단 모드에서 "많이 든 항목을 찾지 못했습니다"가 우유가 없다는 말로 읽히면 안 된다(lib/reason.ts). */}
          <p className={`mt-0.5 text-hero font-bold leading-tight tracking-[-0.02em] ${g.text}`}>{g.label}</p>
          {/* 유제품을 못 찾은 것을 "없음"으로 읽지 않게 바로 아래에 적는다. 차단 모드는 우유 판정이 이 일을 한다. */}
          {!verdict && !hasDairy && <p className="mt-2 font-semibold">유제품은 찾지 못했습니다. 없다는 뜻이 아니니 포장지의 알레르기 표시를 확인하세요.</p>}
          {/* 유제품이 조금 들어 큰 문장이 다른 항목만 말하면(신라면 블랙: 흰쌀·밀가루가 많습니다) 유제품이 든 사실이 묻힌다. 문장에 이미 있으면 되풀이하지 않는다. */}
          {!verdict && hasDairy && !g.label.includes('유제품') && <p className="mt-2 font-semibold">유제품이 들어 있습니다.</p>}
          {evidence && <p className="mt-2">찾은 원재료: <b className="font-semibold">{evidence}</b></p>}
          <p className={`${verdict ? 'mt-1' : 'mt-2'} text-sm text-ink-secondary`}>{g.summary}</p>
          {/* 차단 모드: 우유 판정과 겹치지 않게 유제품을 뺀 세 항목만 색 없이 작게 보인다(lib/reason.ts의 otherAxesLine). */}
          {verdict && <p className="mt-3 border-t border-hairline pt-3 text-sm text-ink-secondary">{otherAxesLine(result)}</p>}
        </div>
        {/* 이름, 원재료, 알레르기 표시를 따로 넘긴다. 이어 붙이면 앞 글의 끝과 뒤 글의 앞이 붙어 다른 낱말로 걸린다.
            "같은 시설에서 제조" 같은 교차오염 안내는 "들어 있을 수도 있습니다"로만 알린다(QA-17, 2027-01-01). */}
        <AvoidNotice {...labelTexts(payload)} className="mt-3" />
        {/* 배점에 출처가 없어 "낮을수록 피부 부담이 적다"고 단정하지 않는다(2026-12-28). "어림 기준" 안내는 접지 않고 늘 보인다. 피부 부하의 뜻(축 이름은 AXIS_LABEL과 같게)은 궁금한 사람만 펼쳐 본다. */}
        <p className="mt-3 text-sm text-ink-secondary">많고 적음은 이 앱이 정한 어림 기준이니 참고로만 보세요.</p>
        <details className="text-sm">
          <summary className="inline-flex min-h-11 cursor-pointer items-center font-semibold underline underline-offset-4">피부 부하란?</summary>
          <p className="pb-2 text-ink-secondary">피부 부하는 유제품, 당류, 흰쌀·밀가루, 기름·지방을 이 앱이 어림해 더한 점수로, 하루 합계와 한도에 씁니다. 건강한 식품인지와는 다릅니다.</p>
        </details>
      </div>
      <p role="status" aria-label="정보 상태" className={freshness ? `mx-5 mb-3 rounded-[var(--radius-control)] bg-canvas px-4 py-2 text-sm ${inspection.freshness === 'updated' ? 'font-semibold' : 'text-ink-secondary'}` : 'sr-only'}>{freshness}</p>
      {verdict?.status === 'present' && (
        <p className="mb-3 flex items-center gap-2 bg-high px-5 py-3 font-semibold text-white">
          <ShieldAlert size={20} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />{verdict.reason}
        </p>
      )}
      {verdict && verdict.status !== 'present' && (
        <div className="mx-5 mb-3 rounded-[var(--radius-control)] border border-hairline px-4 py-3 text-sm">
          <p className="font-semibold">{verdict.status === 'absent' ? '확인한 포장지에 우유 표시가 없습니다' : '우유 여부가 확인되지 않았습니다'}</p>
          <p className="mt-1 text-ink-secondary">{verdict.reason}. {verdict.status === 'absent' ? '제조 시기와 공장에 따라 다를 수 있으니 먹기 전에 포장지를 확인하세요.' : '포장지의 알레르기 표시에서 우유를 확인하세요.'}</p>
          {/* "우유 표시 없음"이라는 말을 넣지 않는다. 확인되지 않은 결과에 그 말이 보이지 않는지 tests/client.test.tsx가 확인한다. */}
          {verdict.status === 'unverified' && <p className="mt-1 text-ink-secondary">원재료 글자만으로는 우유를 놓칠 수 있어, 사람이 포장지로 확인한 상품이 아니면 확인되지 않음으로 보여 드립니다.</p>}
        </div>
      )}
      {inspection.product?.barcode && profile.strictDairyFree && (
        <div className="px-5 pb-1 text-sm" aria-live="polite">
          {reported
            ? <p className="py-2">{reportMessage || '보내고 있습니다'}</p>
            : <button type="button" onClick={() => void report(inspection.product!.barcode!)} className="min-h-11 font-semibold underline underline-offset-4">포장지와 달라요</button>}
        </div>
      )}
      {(result.synergyLabel || result.personalWarning || (result.hasCrossContaminationDairy && verdict?.status !== 'present')) && (
        <div className="mx-5 mb-3 space-y-2 text-sm">
          {result.synergyLabel && (
            <p className="flex items-center gap-2 rounded-[var(--radius-control)] border border-high-line px-4 py-3">
              <AlertTriangle size={20} strokeWidth={1.5} aria-hidden="true" className="shrink-0 text-high" />
              <span className="font-semibold">유제품과 당이 함께 많습니다</span>
            </p>
          )}
          {result.personalWarning && (
            <p className="rounded-[var(--radius-control)] bg-caution-tint px-4 py-3">{result.personalWarning}. <span className="text-ink-secondary">원인을 확정하는 결과는 아닙니다.</span></p>
          )}
          {result.hasCrossContaminationDairy && verdict?.status !== 'present' && (
            <p className="rounded-[var(--radius-control)] border border-hairline px-4 py-3">우유를 사용한 제품과 같은 시설에서 제조됩니다. 점수에는 포함하지 않았습니다.</p>
          )}
        </div>
      )}
      <ul className="mx-5 px-0 py-1" aria-label="항목별 부하">
        {AXIS_KEYS.map((axis, i) => <AxisRow key={`${inspection.key}-${axis}`} axis={axis} result={result} milkAbsent={verdict?.status === 'absent'} sugarGrams={payload.nutrition.sugarGrams} order={i} still={verdict !== null} />)}
      </ul>
      <ScoreDetails key={inspection.key} result={result} />
      {swaps.length > 0 && (
        <section className="mt-6">
          <h3 className="px-5 font-semibold">대신 고를 만한 상품</h3>
          {profile.strictDairyFree && <p className="px-5 pt-1 text-sm text-ink-secondary">포장지로 확인한 상품입니다. 고를 때 바코드를 비추고 포장지를 다시 확인하세요.</p>}
          <ul className="mx-5 mt-2 space-y-2">
            {swaps.map((p) => {
              const r = tryAnalyzeProduct(p, profile);
              return (
                <li key={p.id}>
                  <button type="button" onClick={() => onProduct(p)} className="flex min-h-14 w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-[var(--radius-control)] border border-hairline py-2 pl-3 pr-4 text-left hover:bg-canvas">
                    <FoodIcon {...foodArt(p)} size={40} />
                    {/* flex-1의 기준 너비가 0이라 줄바꿈이 일어나지 않고 이름 칸이 0까지 줄었다. 최소 5rem을 두어 그보다 좁아지면 판정이 아랫줄로 내려간다. */}
                    <span className="min-w-[min(100%,5rem)] flex-1"><span className="block">{p.name}</span><span className="text-sm text-ink-muted">{p.brand}</span></span>
                    <span className="ml-auto flex shrink-0 items-center gap-2"><ResultPill result={r} product={p} profile={profile} /><ChevronRight size={20} strokeWidth={1.5} aria-hidden="true" /></span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <section className="mx-5 mt-6 rounded-[var(--radius-card)] bg-canvas px-4 py-4">
        <h3 className="font-semibold">피부를 위한 작은 습관</h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-secondary">{result.mitigationTips.map((tip) => <li key={tip}>{tip}</li>)}</ul>
      </section>
      <p className="space-y-1 px-5 py-5 text-xs text-ink-muted">
        {inspection.sourceNote && <span className="block">{inspection.sourceNote}</span>}
        <span className="block">{BRAND.disclaimer}</span>
      </p>
      <div className="sticky bottom-0 border-t border-hairline bg-surface/95 p-4 pb-[calc(16px+env(safe-area-inset-bottom))] backdrop-blur-sm short:flex short:flex-wrap short:items-center short:gap-x-4 short:py-2">
        <div className="short:flex-1"><PortionPicker value={portion} onChange={setPortion} /></div>
        <p className="my-2 text-center text-sm text-ink-secondary short:order-last short:mb-0 short:mt-1 short:w-full">
          기록하면 오늘 합계 {loadToday + eaten.totalScore} / {profile.dailyLoadBudget}pt
          {loadToday + eaten.totalScore > profile.dailyLoadBudget && <b className="font-semibold text-high"> · 하루 한도를 넘습니다</b>}
        </p>
        <button type="button" className="btn-primary h-12 w-full short:w-auto short:px-5"
          onClick={() => { onLogged(addLog({ name: payload.productName || '이름 없는 상품', ...eaten, ...(portion === 1 ? {} : { portion }) })); onClose(); }}>
          오늘 식단에 기록 (+{eaten.totalScore}pt)
        </button>
      </div>
    </Sheet>
  );
}
