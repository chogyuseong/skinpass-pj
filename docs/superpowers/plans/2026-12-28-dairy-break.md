# 유제품 쉬기 8주 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 앱의 중심을 스캔에서 "유제품 쉬기 8주"로 옮긴다. 하루 두 번 눌러 기록하고, 매주 요약과 8주 뒤 전후 비교를 본다.

**Architecture:** 날짜 계산과 비교는 `src/shared/engine/dairyBreak.ts`의 순수 함수가 맡고, 답은 기존 저장소(localStorage)에 두 값으로 더한다. 홈, 시작 안내, 피부 로그는 그것을 그리기만 한다. 성분 표시와 주문법은 작은 순수 함수로 나눠 목록과 결과 창이 함께 쓴다.

**Tech Stack:** React 19, Zustand, Zod, Tailwind 4, Vitest + Testing Library(jsdom)

**Spec:** `docs/superpowers/specs/2026-12-28-dairy-break-design.md`

## Global Constraints

- 새 npm 패키지, 외부 연결, 이모지를 쓰지 않는다. 화면 글은 한국어 존댓말.
- 화면에 "원인으로 밝혀", "효과", "개선", "치료", "예방", "안심", "실패"를 새로 쓰지 않는다. 비교 결과 옆에는 우연이나 다른 이유일 수 있다는 글을 접지 않고 둔다.
- 유제품을 못 찾은 것을 "없음"이라고 적지 않는다("찾지 못했습니다", "확인되지 않음").
- 점수, 우유 판정, 72시간 분석, `src/worker`, `db`는 고치지 않는다. `correlationEngine.ts`는 `FLARE`를 내보내기만 한다.
- 저장할 값을 바꾸는 동작은 맨 앞에서 `pullOtherTab()`을 부른다. 백업 형식 번호는 1 그대로 두고, 새 값이 없는 옛 파일도 읽는다.
- 누르는 곳 44px 이상, 글자 200%에서 잘리지 않음, 390px에서 가로 스크롤 없음. 차단 모드에서는 새 움직임을 넣지 않는다.
- 기존 테스트는 화면이 실제로 바뀐 곳만 고치고 지키던 뜻은 남긴다. 파일 머리 주석의 말투를 따르고, 바뀐 설명도 함께 고친다.
- 브랜치 `dairy-break`에서 작업별로 커밋한다. 푸시와 배포는 하지 않는다.

## Review Focus

- 기기 시계를 뒤로 돌리거나 시간대를 옮긴 때: 며칠째가 0이나 음수가 되지 않고 1일째로 보인다(Task 1).
- 며칠 동안 앱을 열지 않은 때: 빠진 날이 쉰 날로 세지지 않고, 처음부터 다시 하라고 하지 않는다(Task 1, 5).
- 홈을 켜 둔 채 자정이 지난 때: "어제"가 새 어제로 바뀌고, 이미 저장한 답이 다른 날로 옮겨지지 않는다(Task 5).
- 옛 버전의 저장값이나 백업 파일, 일부가 손상된 답: 나머지 기록이 살아 있고 앱이 열린다(Task 2).
- 쉬는 중에 유제품 완전 차단을 켠 때: 진행 중인 기록이 사라지지 않는다(Task 5).

---

### Task 1: 날짜와 비교 계산

**Files:** Create `src/shared/engine/dairyBreak.ts`, `scripts/simulate-break.ts`. Modify `src/shared/engine/correlationEngine.ts`(`FLARE`에 `export`). Test `tests/dairyBreak.test.ts`.

**Interfaces — Produces:**
```ts
export const BASELINE_DAYS = 14, PROGRAM_DAYS = 56, COMPARE_FROM_DAY = 29;
export type DairyAnswer = 'none' | 'little' | 'ate';
export interface DairyDay { day: string; answer: DairyAnswer }      // day: 먹은 날(YYYY-MM-DD). 답한 날이 아니다
export interface DairyBreak { startedOn: string }
export interface DayStatus { day: string; status: SkinStatus }
export function dayNumber(b: DairyBreak, day: string): number       // 시작한 날이 1. 앞선 날은 0 이하
export function breakProgress(b: DairyBreak, today: string): { dayNumber: number; week: number; phase: 'baseline' | 'break' | 'done' }  // dayNumber 최소 1, week 1~8
export function weekSummary(b: DairyBreak, days: readonly DairyDay[], skin: readonly DayStatus[], week: number): { week: number; answered: number; rested: number; ate: number; flares: number; checkins: number }
export interface Tally { flares: number; total: number }
export function compareBreak(b: DairyBreak, days: readonly DairyDay[], skin: readonly DayStatus[]): { kind: 'fewCheckins' | 'alreadyLow' | 'notRested' | 'fewer' | 'similar' | 'more'; before: Tally; after: Tally }
```
`rested`는 `none`만, `ate`는 `little`과 `ate`를 센다. 홍조는 `checkins`와 `total`에서 뺀다. 날짜 차이는 `Date.UTC`로 계산한다.

- [ ] 테스트(시작일 `2026-12-28`):
  - `breakProgress`: 12-28 → `{1, 1, 'baseline'}`, 2027-01-10 → 14일째 `baseline`, 01-11 → 15일째 3주 `break`, 02-21 → 56일째 8주 `break`, 02-22 → `done`(week 8), 12-20(시계가 뒤로 감) → 1일째 `baseline`
  - `weekSummary`: 답 없는 날은 `answered`, `rested`, `ate` 어디에도 없다. 시작 전과 다른 주의 답은 세지 않는다. 홍조는 `checkins`에 없다.
  - `compareBreak`: 평소 14일 중 트러블 7, 뒤 4주 28일 중 6 → `fewer`, `before {7,14}`, `after {6,28}`. 뒤 4주 14/28 → `similar`. 21/28 → `more`. 차이가 정확히 20%p → `fewer`. 15~28일째의 트러블은 결과를 바꾸지 않는다.
  - 걸러 내는 경계: 평소 체크인 6번 → `fewCheckins`, 7번이면 통과. 평소 먹은 날 2일 → `alreadyLow`, 3일이면 통과. 쉬기에 답 20일 → `notRested`. 답 30일 중 `none` 20일 → `notRested`, 21일이면 통과. 둘 이상 걸리면 `fewCheckins`가 먼저.
- [ ] `npx vitest run tests/dairyBreak.test.ts` 실패 확인 → 구현 → 통과
- [ ] `scripts/simulate-break.ts`: `compareBreak`를 그대로 불러 가상 기록으로 `fewer`의 비율을 출력한다. 시드 고정, 각 6,000회, 답과 체크인 15% 빠짐, 이어짐 0.6. 다섯 경우: 무관 40%, 무관하고 나쁠 때 시작(+35%p가 10일에 걸쳐 줄어듦), 50→15%, 45→25%(둘 다 10일에 걸쳐 변함), 무관하고 이어짐 없음. 설계 문서의 27·53·65·47%와 5%p 넘게 다르면 설계 문서의 숫자를 실제 출력으로 고친다.
- [ ] 커밋

### Task 2: 저장, 백업, 지표

**Files:** Modify `src/client/store/useSkinPassStore.ts`, `src/client/lib/backup.ts`, `src/shared/usage/events.ts`, `src/client/components/profile/PrivacySheet.tsx`, `src/client/components/profile/ProfileView.tsx`(지우기 확인 문구에 "유제품 답"), `docs/metrics.md`, `docs/legal/privacy-draft.md`. Test `tests/dairyBreakStore.test.ts`, `tests/usage.test.ts`.

**Interfaces — Consumes:** Task 1의 타입과 `dayNumber`. **Produces:** 상태 `dairyBreak: DairyBreak | null`, `dairyDays: DairyDay[]`, 동작 `startBreak(): void`, `stopBreak(): void`, `answerDairy(day: string, answer: DairyAnswer): boolean`. 둘 다 `Saved`에 든다. 이벤트 `break_started`, `dairy_saved`.

- [ ] 테스트:
  - `startBreak()` 뒤 `dairyBreak.startedOn`이 오늘이고 localStorage에도 있다.
  - `answerDairy`: 쉬기 전이면 `false`. 오늘, 시작 전날, 7일보다 앞선 날, 57일째 날은 `false`이고 저장하지 않는다. 어제는 `true`. 같은 날 다시 답하면 하나만 남고 값이 바뀐다.
  - `stopBreak()` 뒤 `dairyBreak`는 `null`, `dairyDays`는 그대로. `resetAll()` 뒤 둘 다 비워진다.
  - `restore`: 새 값이 없는 옛 저장값 → `null`과 `[]`이고 기존 기록 유지. `dairyDays`에 잘못된 날짜(`2026-13-40`)나 모르는 답이 섞이면 그 항목만 빠진다. `startedOn`이 날짜가 아니면 `null`.
  - 백업: 내보낸 파일을 가져오면 같다. 새 값이 없는 옛 파일도 읽는다. 합칠 때 같은 날은 지금 기기의 답이 남고, 진행 중인 쉬기가 있으면 그것을 지킨다.
  - 다른 탭이 저장한 `dairyDays`를 `answerDairy`가 덮어쓰지 않는다(`tests/client.test.tsx`의 다른 탭 테스트와 같은 방식).
- [ ] 실패 확인 → 구현(답은 최근 400개까지) → 통과
- [ ] 개인정보 안내와 초안에 "유제품을 먹었는지에 대한 답"(기기에만 저장)과 새 횟수 두 가지를, `docs/metrics.md`에 이벤트와 지표 두 줄(시작 비율 `break_started / open_new`, 매일 답 `dairy_saved / open_return`)을 더한다. 커밋

### Task 3: 등급 대신 성분

**Files:** Create `src/client/lib/findings.ts`. Modify `src/client/lib/reason.ts`, `src/client/components/ui/ScorePill.tsx`, `src/client/components/result/ResultDrawer.tsx`, `src/client/components/dining/DiningExplorer.tsx`, `src/client/components/layout/AppShell.tsx`. Test `tests/findings.test.ts`, 고칠 곳 `tests/client.test.tsx`, `tests/explain.test.tsx`, `tests/reason.test.ts`, `tests/unknownProduct.test.tsx`.

**Interfaces — Produces:**
```ts
export interface Finding { label: string; tone: 'high' | 'moderate' | 'neutral' }
export function finding(axes: AxisScores, hasDairy: boolean): Finding   // findings.ts
export function otherAxesLine(result: SkinLoadResult): string           // reason.ts, 유제품을 뺀 세 항목
```
`finding`의 순서: 유제품 있음(high) → 상한의 0.7 이상인 항목 중 가장 큰 것 "당류 많음"(high) → 0.4 이상 "당류 보통"(moderate) → "많이 든 것 없음"(neutral). `hasDairy`는 상품이면 `axes.dairy > 0 || milkOnLabel === true`, 메뉴면 `dairyStatus === 'contains'`.

- [ ] 테스트:
  - 내장 스팸 → `많이 든 것 없음`, neutral. 초코에몽 → `유제품 있음`. 포도 구미 젤리 → `당류 많음`.
  - `otherAxesLine`: 당류가 많으면 `당류가 많습니다`, 없으면 `당류, 흰쌀·밀가루, 기름·지방은 많지 않습니다`. 유제품만 많은 상품에서 "유제품"이라는 말이 없다.
  - 결과 창(일반): 큰 글자가 `reasonLine`의 문장이다. 스팸 결과의 화면 어디에도 `부담 낮음`이 없고, `건강한 식품인지 알려 주는 결과가 아닙니다`가 보인다. 유제품을 못 찾으면 `유제품은 찾지 못했습니다. 없다는 뜻이 아니니 포장지의 알레르기 표시를 확인하세요.`
  - 결과 창(차단 모드): 판정 글자, 차단 띠, "확인되지 않음" 안내는 전과 같다. 피부 부하 줄은 `otherAxesLine`으로 바뀐다.
  - 목록: 차단 모드의 "유제품 차단"과 "확인되지 않음", 일반 모드에서 우유를 모르는 메뉴의 "확인되지 않음"은 전과 같다.
- [ ] 실패 확인 → 구현 → 통과. 대체품 제목은 `대신 고를 만한 상품`, 어림 안내는 `많고 적음은 이 앱이 정한 어림 기준이니 참고로만 보세요.`로 바꾼다.
- [ ] `grep -rnE "부담 (낮음|높음)" src/client`가 주석 말고는 비어 있는지 확인하고 커밋

### Task 4: 우유 없이 고르는 법

**Files:** Create `src/client/lib/dairyFreeOrder.ts`. Modify `src/client/components/dining/DiningExplorer.tsx`. Test `tests/dairyFreeOrder.test.ts`, `tests/client.test.tsx`.

**Interfaces — Produces:** `dairyFreeOrder(m: FranchiseMenu): { kind: 'order' | 'swap'; text: string } | null`. 유제품이 든 메뉴가 아니면 `null`. 주문 팁이 우유를 실제로 빼거나 바꾸는 말일 때만 `order`(팁 그대로), 아니면 `swap`(`cleanSwapMenu`). 모르는 팁은 `swap`으로 떨어진다.

- [ ] 테스트: 내장 메뉴에서 `order` 36개, `swap` 31개. 스타벅스 카페 라떼 `order`, 배스킨라빈스 엄마는 외계인 `swap`(`아메리카노`), 메가MGC커피 고구마라떼 `swap`, 아메리카노 `null`. `order`의 글에 `절반만|작은 크기|나눠` 가 없다(시럽을 절반으로 줄이라는 말은 허용).
- [ ] 화면 테스트: 펼치지 않은 줄에 `우유 없이 주문` 또는 `대신 고르기`가 보인다. 우유를 모르는 메뉴에는 보이지 않는다. 목록 위에 `공개된 메뉴 구성으로 어림잡은 정보입니다. 우유 성분은 매장에 확인하세요.`가 있다. 펼친 설명의 `안전하게 주문하기`는 `주문할 때`로 바뀐다.
- [ ] 실패 확인 → 구현 → 통과 → 커밋

### Task 5: 홈

**Files:** Create `src/client/components/break/DairyButtons.tsx`, `src/client/components/break/BreakCard.tsx`, `src/client/components/break/StartBreakSheet.tsx`, `src/client/components/log/TodayLoad.tsx`(홈의 `TodayDrop`, `TodayAxes`, `axisPresence`를 옮김). Modify `src/client/components/home/HomeView.tsx`, `src/client/components/log/SkinLogView.tsx`(맨 위에 `TodayLoad`), `src/client/components/ui/LoadDrop.tsx`(`label?: string`), `src/client/App.tsx`(`#checkin` → 홈), `src/client/components/log/CheckinReminder.tsx`(→ 홈), `scripts/serviceWorkerPlugin.ts`(주석). Test `tests/breakHome.test.tsx`, 고칠 곳 `tests/home.test.tsx`, `tests/loadDrop.test.tsx`, `tests/dayRollover.test.tsx`, `tests/logging.test.tsx`, `tests/pushClient.test.tsx`, `tests/focusFlow.test.tsx`.

**Interfaces — Consumes:** Task 1, 2. **Produces:** `DairyButtons({ value, onPick, labelledBy })`, `skinDays(checkins: readonly SkinCheckin[]): DayStatus[]`(`BreakCard.tsx`에서 내보냄. `dayKey`로 기기 날짜를 쓴다).

홈의 순서(쉬는 중): 물방울과 `유제품 쉬기 · 3주차`, `18일째`(평소 기간이면 `평소대로 먹는 기간`, 쉬기면 `쉬는 기간`) → 유제품 질문 → 피부 체크인 → `이번 주: 쉰 날 5일 · 트러블 2일`(평소 기간은 `유제품 먹은 날 3일 · 트러블 2일`) → `우유 없이 고르는 법`, `상품 스캔` 버튼과 검색 → 설치 권유 → 최근 상품.

- [ ] 테스트:
  - 쉬기 전(일반): `유제품 쉬기 8주` 카드와 `시작하기`. 누르면 안내 창이 열리고 `오늘부터 시작하기`를 눌러야 시작된다. 창에 `하루 먹었어도 그대로 이어 가면 됩니다`, 칼슘 안내, `성장기이거나 임신·수유 중이거나 치료 중이라면 시작하기 전에 의사와 상의하세요`가 보인다.
  - 쉬기 전(차단 모드): 쉬기 카드가 없고 체크인과 두 버튼은 있다. 쉬는 중에 차단을 켜면 진행 화면이 그대로 있다.
  - 1일째: 유제품 버튼 대신 `유제품 질문은 내일 아침부터 시작합니다`. 2일째: 답하면 어제 날짜로 저장되고 버튼이 눌린 상태가 된다. 물방울 이름이 `유제품 쉬기 56일 중 1일 기록`이고 `data-drip="true"`.
  - 5일 동안 답이 없다가 열어도 `실패`나 `처음부터`라는 말이 없고 며칠째인지 그대로다.
  - 켜 둔 채 자정이 지나면 질문이 새 어제로 비워지고, 전날 답은 그대로다.
  - 57일째: 비교 문장이 보이고 `다른 이유이거나 우연일 수 있습니다`가 접히지 않고 보인다. 56일째를 답하지 않았으면 질문도 보인다.
  - `#checkin`으로 열면 홈. 설치 권유는 답 2개부터 보인다. 옮긴 오늘 부하 물방울의 기존 테스트는 피부 로그 탭에서 통과한다.
- [ ] 비교 문장(여섯 가지 그대로 쓴다):
  - fewer: `쉬는 동안 트러블이 적었습니다` / more: `쉬는 동안 트러블이 더 많았습니다` / similar: `쉬기 전과 비슷했습니다`
  - 공통 둘째 줄: `평소 14번 중 7번, 쉬는 동안 28번 중 6번`, 셋째 줄: `수면, 스트레스, 생리 주기, 계절, 화장품처럼 다른 이유이거나 우연일 수 있습니다. 유제품 때문인지는 이 기록만으로 알 수 없습니다.`
  - fewCheckins: `피부 체크인이 적어 비교하지 않았습니다` / alreadyLow: `쉬기 전에도 유제품을 거의 드시지 않아 비교하지 않았습니다` / notRested: `유제품을 쉰 날이 적어 비교하지 않았습니다`
- [ ] 실패 확인 → 구현 → 통과 → 커밋

### Task 6: 시작 안내

**Files:** Modify `src/client/components/onboarding/WelcomeSheet.tsx`, `src/client/App.tsx`. Test `tests/onboarding.test.tsx`.

- [ ] 테스트: 소개에 `유제품을 8주 쉬어 보고, 내 피부 기록이 어떻게 달라지는지 봅니다`와 `피부 문제의 이유를 진단하는 앱이 아닙니다`가 보인다. `시작하기` → 질문 하나(`우유(유제품)를 피해야 하나요?`). "아니요"로 마치면 홈에 쉬기 카드가 보이고, "네"로 마치면 차단이 켜지고 쉬기 카드가 없다. 고르지 않고 누르면 전처럼 오류를 알린다. 피부 타입 질문과 예시 체험은 없고, 저장된 피부 타입은 바뀌지 않는다. 안내 중 카메라를 켜지 않는 테스트는 유지한다.
- [ ] 실패 확인 → 구현(`tryExample`, `onTry` 제거) → 통과 → 커밋

### Task 7: 피부 로그

**Files:** Create `src/client/components/break/BreakReport.tsx`. Modify `src/client/components/log/SkinLogView.tsx`. Test `tests/breakReport.test.tsx`.

- [ ] 테스트:
  - 지난 날을 고르면 그날의 유제품 질문이 체크인 아래에 보이고, 답은 고른 날에 저장된다. 오늘, 시작 전날, 쉬기 전에는 보이지 않는다.
  - 지난 주부터 이번 주까지 한 줄씩: `3주 · 쉰 날 5일 · 트러블 2일`. 답이 하나도 없는 주는 `기록 없음`.
  - 끝난 뒤 Task 5와 같은 비교 문장과 `새로 시작하기`(안내 창을 연다).
  - `그만두기` → 확인 창(`지금까지의 답과 체크인은 지워지지 않습니다`, 처음 포커스는 취소) → 그만두면 `dairyBreak`가 `null`, 답은 그대로.
- [ ] 실패 확인 → 구현 → 통과 → 커밋

### Task 8: 문서와 전체 확인

**Files:** Create `docs/decisions/0005-유제품쉬기-중심.md`. Modify `docs/decisions/README.md`, `README.md`, `현재상태.md`, `docs/작업기록.md`, `docs/scoring-rationale.md`(비교 기준과 모의실험 표), `docs/launch/출시로드맵.md`(원칙을 바꾼 이유, 4주차 판단 기준), `docs/launch/베타테스트.md`(체크리스트, 모집 대상), `docs/launch/법률검토요청.md`(서비스 요약과 질문 두 개: 건강 프로그램·의료기기로 볼 여지, 청소년에게 식품군을 쉬게 하는 안내의 책임).

- [ ] 문서를 고친다. 숫자는 실제 출력에서 옮긴다.
- [ ] `npm run typecheck && npm test && npm run build` 통과. 테스트 수를 `현재상태.md`에 적는다.
- [ ] 실제 브라우저(390×844)에서 확인: 새 기기, 1일째, 2일째 답하기, 18일째, 57일째 비교, 차단 모드, 글자 200%, 360×640. 날짜는 localStorage의 `startedOn`을 바꿔 만든다. 콘솔 오류 0건, 가로 스크롤 없음.
- [ ] 커밋
