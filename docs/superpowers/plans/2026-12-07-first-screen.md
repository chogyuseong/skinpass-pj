# 첫 화면: 소개와 예시 체험 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 처음 연 사람이 소개 화면에서 앱이 무엇인지 보고, 버튼 한 번으로 예시 상품 결과를 체험한 뒤 질문에 답하게 한다.

**Architecture:** `WelcomeSheet`에 소개 단계를 넣고, App이 예시 결과를 여는 동안 시트를 숨긴다. 저장소에 `cameraStarted`(카메라를 한 번 켰는지)와 `onboardedOn`(시작 안내를 마친 날)을 더해 첫날의 카메라 자동 켜기와 체크인 안내를 막는다.

**Tech Stack:** React, zustand(persist), Vitest + Testing Library(jsdom)

**Spec:** `docs/superpowers/specs/2026-12-07-first-screen-design.md`

## Global Constraints
- 예시 상품 ID: `p-type-banana-milk`(바나나맛 가공유)
- 우유 질문은 없애지 않는다. 시작 안내를 마치기 전(`onboarded === false`)에는 카메라를 켜지 않는다(지금의 `paused` 유지).
- 시작 안내 창을 그냥 닫으면 `finishOnboarding({})`로 다시 묻지 않고, `resetAll()` 뒤에는 다시 묻는다. 소개 단계도 같다.
- 건강 효과를 단정하는 표현을 쓰지 않는다(12-05에 낮춘 문구 기준).
- 이미 쓰던 기기(저장된 값에 새 필드가 없음)는 지금처럼 카메라를 자동으로 켠다.
- 파일 머리 주석의 "확인할 테스트" 줄을 프로젝트 관례대로 유지·갱신한다.
- 검증 명령: `npm run typecheck && npm test && npm run build`

## Review Focus
1. 예시 결과를 보는 중에 새로고침 → 소개 화면부터 다시 나와야 한다(소개를 봤는지는 저장하지 않음). Task 4에서 확인.
2. 예시 결과 창을 닫으면 질문 단계가 나와야 하며, 소개 단계로 돌아가면 안 된다. Task 4 테스트.
3. 소개 단계에서 창을 닫으면(`cancel`) 다시 묻지 않고 `onboarded`가 true가 된다. Task 4 테스트.
4. 카메라 권한을 거부한 뒤에도 `cameraStarted`가 true로 남아 다음에는 자동으로 시도한다. 브라우저가 거부를 기억하므로 "권한이 꺼져 있습니다" 안내가 나오는 것이 맞다. Task 3 테스트("누르면 켜고 기억한다").
5. 이전 버전에서 넘어온 기기는 `cameraStarted`가 true로 읽혀 카메라 버튼이 나오지 않아야 한다. Task 1 테스트.

---

### Task 1: 저장소에 `cameraStarted`, `onboardedOn` 더하기

**Files:**
- Modify: `src/client/store/useSkinPassStore.ts`(State, 초기값, `finishOnboarding`, `resetAll`, `partialize`, `merge`, 새 reader 두 개)
- Test: `tests/onboarding.test.tsx`의 `describe('시작 안내 저장')`

**Interfaces:**
- Produces:
  - `State.cameraStarted: boolean`. 새 기기와 `resetAll()` 뒤에는 false
  - `State.startCamera(): void`: `cameraStarted`를 true로 바꿔 저장한다(`pullOtherTab()`으로 시작)
  - `State.onboardedOn: string | null`: 시작 안내를 마친 날(`dayKey` 형식). `finishOnboarding`이 오늘로 정하고 `resetAll()`이 null로 되돌린다
  - `export function readCameraStarted(saved: unknown): boolean`: 값이 boolean이면 그대로 쓴다. 저장된 객체에 값이 없으면 true(이전 버전 기기), 저장된 것이 없으면 false
  - `export function readOnboardedOn(saved: unknown): string | null`: `YYYY-MM-DD` 형식의 문자열만 받고 나머지는 null
  - 두 값 모두 `partialize`와 `merge`에 넣는다

- [ ] **Step 1: 실패하는 테스트 쓰기**
```ts
it('카메라를 켰는지 읽는다: 새 기기는 false, 이전 버전 기기는 true', () => {
  expect(readCameraStarted(undefined)).toBe(false);
  expect(readCameraStarted({ onboarded: true, profile: {} })).toBe(true);
  expect(readCameraStarted({ cameraStarted: false })).toBe(false);
});
it('시작 안내를 마친 날을 저장하고, 모든 기록을 지우면 지운다', () => {
  store().finishOnboarding({});
  expect(store().onboardedOn).toBe(dayKey(new Date()));
  expect(JSON.parse(localStorage.getItem('skinpass') ?? '{}').state.onboardedOn).toBe(dayKey(new Date()));
  store().startCamera();
  store().resetAll();
  expect(store().onboardedOn).toBeNull();
  expect(store().cameraStarted).toBe(false);
});
it('마친 날은 날짜 형식만 읽는다', () => {
  expect(readOnboardedOn({ onboardedOn: '2026-12-07' })).toBe('2026-12-07');
  expect(readOnboardedOn({ onboardedOn: 'x' })).toBeNull();
});
```
(`dayKey`는 `../src/client/lib/format.ts`에서 import)

- [ ] **Step 2: 실패 확인**: `npx vitest run tests/onboarding.test.tsx`. 위 세 테스트가 import 오류나 기대값 불일치로 FAIL
- [ ] **Step 3: 구현**(위 Interfaces 그대로)
- [ ] **Step 4: 통과 확인**: `npx vitest run tests/onboarding.test.tsx`. 모두 PASS
- [ ] **Step 5: 커밋**: `git commit -m "첫 화면: 카메라를 켰는지와 시작한 날을 기기에 저장"`

### Task 2: 시작한 날에는 체크인 안내 숨기기

**Files:**
- Modify: `src/client/components/log/CheckinReminder.tsx`(머리 주석에 이유 한 줄)
- Test: `tests/logging.test.tsx`의 `describe('아침 체크인 안내')`

**Interfaces:**
- Consumes: Task 1의 `onboardedOn`

- [ ] **Step 1: 실패하는 테스트 쓰기**
```ts
it('시작 안내를 마친 날에는 알리지 않는다', () => {
  useSkinPassStore.setState({ onboardedOn: dayKey(new Date()) });
  mount();
  expect(screen.queryByRole('button', { name: '체크인하기' })).toBeNull();
});
it('시작한 다음 날부터는 알린다', () => {
  useSkinPassStore.setState({ onboardedOn: dayKey(daysAgo(1)) });
  mount();
  expect(screen.getByRole('button', { name: '체크인하기' })).toBeTruthy();
});
```
- [ ] **Step 2: 실패 확인**: `npx vitest run tests/logging.test.tsx`. 첫 테스트 FAIL
- [ ] **Step 3: 구현**: `onboardedOn === dayKey(new Date())`이면 null을 반환
- [ ] **Step 4: 통과 확인**: 같은 명령으로 PASS
- [ ] **Step 5: 커밋**: `git commit -m "첫 화면: 시작한 날에는 체크인 안내를 보이지 않음"`

### Task 3: 처음에는 "카메라 켜기" 버튼으로 켜기

**Files:**
- Modify: `src/client/components/scanner/ScannerView.tsx`(`useCamera` 호출과 카메라 영역의 안내)
- Modify: `tests/client.test.tsx:40`. 카메라 테스트가 지금처럼 자동으로 켜지게 `useSkinPassStore.setState({ onboarded: true, cameraStarted: true })`로 바꾼다
- Test: `tests/onboarding.test.tsx`에 `describe('처음 카메라 켜기')` 추가

**Interfaces:**
- Consumes: Task 1의 `cameraStarted`, `startCamera()`
- 동작:
  - `useCamera(suspended || !cameraStarted, onBarcode)`로 호출하고, `slow` 타이머도 같은 조건으로 멈춘다
  - `!cameraStarted && !busy && !message`이면 틀 안에 문구 "바코드를 비추면 상품을 찾아 드립니다"와 버튼 "카메라 켜기"를 보여 준다(접근 이름 `카메라 켜기`). 누르면 `startCamera()`를 부른다
  - 이때는 "카메라를 켜고 있습니다"를 보여 주지 않는다

- [ ] **Step 1: 실패하는 테스트 쓰기**(`getUserMedia` 목과 `play` 목은 기존 '처음 열면 시작 안내가 뜨고…' 테스트와 같은 방식)
```ts
it('새 기기는 카메라를 자동으로 켜지 않고 버튼을 보여 준다', async () => {
  useSkinPassStore.setState({ onboarded: true });
  mount();
  await new Promise((r) => setTimeout(r, 50));
  expect(getUserMedia).not.toHaveBeenCalled();
  expect(screen.queryByText('카메라를 켜고 있습니다')).toBeNull();
  expect(screen.getByRole('button', { name: '카메라 켜기' })).toBeTruthy();
});
it('누르면 켜고 기억한다', async () => {
  useSkinPassStore.setState({ onboarded: true });
  mount();
  fireEvent.click(screen.getByRole('button', { name: '카메라 켜기' }));
  await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
  expect(store().cameraStarted).toBe(true);
});
it('한 번 켠 기기는 자동으로 켠다', async () => {
  useSkinPassStore.setState({ onboarded: true, cameraStarted: true });
  mount();
  await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
});
```
- [ ] **Step 2: 실패 확인**: `npx vitest run tests/onboarding.test.tsx`. 첫 두 테스트 FAIL
- [ ] **Step 3: 구현**(위 동작). `tests/client.test.tsx:40`도 함께 바꾼다
- [ ] **Step 4: 통과 확인**: `npx vitest run tests/onboarding.test.tsx tests/client.test.tsx`. 모두 PASS
- [ ] **Step 5: 커밋**: `git commit -m "첫 화면: 처음에는 카메라를 버튼으로 켬"`

### Task 4: 소개 단계와 예시 체험

**Files:**
- Modify: `src/client/components/onboarding/WelcomeSheet.tsx`(props, 소개 단계, 머리 주석)
- Modify: `src/client/App.tsx`(소개를 봤는지 상태, 예시 열기, 시트를 보이는 조건)
- Test: `tests/onboarding.test.tsx`의 `describe('시작 안내 화면')`

**Interfaces:**
- Consumes: App의 `showProduct(p: Product)`, `PRODUCTS`(`src/shared/data/seedData.ts`)
- Produces: `WelcomeSheet({ intro, onTry, onSkipIntro }: { intro: boolean; onTry(): void; onSkipIntro(): void })`
  - `intro`가 true면 소개 단계, false면 지금의 질문 단계를 보여 준다. 두 단계 모두 Sheet `label="스킨패스 시작하기"`, 닫기는 `finish({})`
- App:
  - `const [introSeen, setIntroSeen] = useState(false)`(저장하지 않음)
  - `onTry`: `setIntroSeen(true)` 뒤 `PRODUCTS`에서 `p-type-banana-milk`를 찾아 `showProduct`로 연다
  - `onSkipIntro`: `setIntroSeen(true)`
  - 렌더 조건: `{!onboarded && inspection === null && <WelcomeSheet … />}`
- 소개 단계의 문구(그대로 쓴다):
  - 제목(h2): `스킨패스`
  - 본문: `먹기 전에 바코드를 찍으면, 피부에 부담이 될 수 있는 성분을 점수로 보여 드립니다.`
  - 목록: `우유·당·기름 성분을 원재료에서 찾아 알려 드립니다` / `카페·외식 메뉴도 찾아볼 수 있습니다` / `기록은 이 기기에만 저장됩니다`
  - 큰 버튼(`bg-ink` 흰 글씨, 지금의 시작하기 버튼과 같은 모양): `예시 상품으로 체험하기`
  - 작은 버튼(밑줄 글씨): `바로 시작하기`

- [ ] **Step 1: 기존 테스트 고치기와 새 테스트 쓰기**
  - 파일 위쪽에 도우미 `const skipIntro = () => fireEvent.click(within(welcome()).getByRole('button', { name: '바로 시작하기' }));`를 두고, 질문 단계를 다루는 기존 테스트는 `mount()` 다음에 `skipIntro()`를 부른다
  - '처음 열면 시작 안내가 뜨고, 닫기 전에는 카메라를 켜지 않는다'는 마지막 기대를 `screen.getByRole('button', { name: '카메라 켜기' })`가 보이는 것으로 바꾼다(Task 3에 따라)
```ts
it('처음 열면 소개를 보여 준다', () => {
  mount();
  expect(within(welcome()).getByRole('heading', { name: '스킨패스' })).toBeTruthy();
  expect(within(welcome()).queryByText('우유(유제품)를 피해야 하나요?')).toBeNull();
});
it('예시로 체험하면 바나나맛 가공유 결과를 열고, 닫으면 질문을 묻는다', () => {
  mount();
  fireEvent.click(within(welcome()).getByRole('button', { name: '예시 상품으로 체험하기' }));
  expect(screen.queryByRole('dialog', { name: '스킨패스 시작하기' })).toBeNull();
  expect(screen.getAllByText('바나나맛 가공유').length).toBeGreaterThan(0);
  expect(store().onboarded).toBe(false);
  // 결과 창 닫기: ResultDrawer의 닫기 버튼 접근 이름을 확인해 쓴다
  fireEvent.click(screen.getByRole('button', { name: /닫기/ }));
  expect(within(welcome()).getByText('우유(유제품)를 피해야 하나요?')).toBeTruthy();
});
it('바로 시작하면 질문을 묻는다', () => {
  mount();
  skipIntro();
  expect(within(welcome()).getByText('우유(유제품)를 피해야 하나요?')).toBeTruthy();
});
it('소개에서 창을 닫아도 다시 묻지 않는다', () => {
  mount();
  fireEvent(welcome(), new Event('cancel', { cancelable: true }));
  expect(store().onboarded).toBe(true);
});
```
- [ ] **Step 2: 실패 확인**: `npx vitest run tests/onboarding.test.tsx`. 새 테스트와 고친 테스트 FAIL
- [ ] **Step 3: 구현**(위 Interfaces 그대로)
- [ ] **Step 4: 통과 확인**: `npx vitest run tests/onboarding.test.tsx`. 모두 PASS
- [ ] **Step 5: 커밋**: `git commit -m "첫 화면: 소개를 먼저 보여 주고 예시 상품으로 체험"`

### Task 5: 전체 검증, 화면 확인, 문서

**Files:**
- Modify: `README.md`의 "처음 열면 시작 안내를 보여 주고…" 줄을 새 흐름에 맞게 고친다
- Modify: `배포이어하기.md`에 완료 항목 한 줄 추가(날짜 2026-12-07, 테스트 수, 아직 스테이징에 배포하지 않음)

- [ ] **Step 1**: `npm run typecheck && npm test && npm run build`. 오류 0, 실패 0
- [ ] **Step 2**: `npm run build && npm run dev:worker`로 연 `http://localhost:8787`을 390×844 브라우저에서 확인한다. 저장소를 비운 상태에서 시작해 소개 → 예시 결과 → 닫기 → 질문 → 시작하기 → "카메라 켜기" 버튼까지 보이고 콘솔 오류가 없어야 한다. 화면 캡처는 `.playwright-mcp/`에 둔다(커밋하지 않음)
- [ ] **Step 3: 커밋**: `git commit -m "첫 화면: README와 배포 이어하기 기록"`(설계 문서와 이 계획도 함께 넣는다. `docs/launch/출시로드맵 copy.md`는 넣지 않는다)
- [ ] 스테이징 배포는 하지 않는다. 사용자에게 따로 묻는다.
