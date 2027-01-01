/**
 * 열린 창(ui/Sheet.tsx)과 홈이 아닌 탭을 브라우저의 뒤로 가기와 연결한다.
 *
 * 왜 필요한가: 창을 열어도 주소가 바뀌지 않아서, 휴대폰의 뒤로 가기를 누르면 창이 닫히는 대신 앱을 벗어났다.
 * 탭도 같아서 홈이 아닌 탭에서 뒤로 가기를 누르면 홈이 아니라 앱 밖으로 나갔다(QA-11, 2027-01-01에 고침).
 *
 * 생각하는 방법: 뒤로 가기로 하나씩 걷어 낼 "겹"을 센다. 맨 아래는 홈이고, 그 위에
 *   - 홈이 아닌 탭에 있으면 탭 겹 하나(탭을 몇 번 옮겨도 하나다. 그래서 뒤로 가기 한 번이면 홈이다),
 *   - 그 위에 열린 창마다 하나씩.
 * 방문 기록의 칸마다 "이 칸까지 겹이 몇 개인지"(sheetDepth. 이름은 창만 세던 때의 것을 그대로 둔다)를 적어 둔다.
 * 지금 칸에 적힌 숫자(labelled)와 실제 겹의 수(wanted)를 맞추는 것이 이 파일이 하는 일의 전부다.
 * 칸에는 숫자만 있고 무슨 겹인지는 적지 않는다. 그래서 검색 창에서 메뉴를 눌러 창이 닫히며 카페·외식으로 옮기면
 * 창 겹이 탭 겹으로 바뀔 뿐 수가 같아 방문 기록을 건드리지 않는다.
 *   - 겹이 더 많으면: 칸을 하나 쌓는다(주소는 그대로).
 *   - 칸이 더 많으면(버튼이나 ESC로 닫았거나 홈 탭을 직접 누른 경우): history.go로 남은 칸을 뺀다.
 *     홈 탭을 직접 누르면 탭 칸이 빠지므로, 그 뒤의 뒤로 가기는 홈에서 누른 것과 같이 앱을 벗어난다.
 *   - 사용자가 뒤로 가기를 누르면: 브라우저가 이전 칸으로 가면서 popstate를 보낸다. 그 칸의 숫자보다 위에 있는 창을 닫고,
 *     탭 겹까지 내려갔으면 홈으로 간다(trackTab에 받은 goHome).
 *   - 앞으로 가기로 숫자가 더 큰 칸에 오면 아무것도 다시 열지 않는다. 칸이 겹보다 많은 채로 두었다가,
 *     다음에 창을 열거나 탭을 옮기면 그 칸을 물려받는다(겹이 줄 때만 칸을 뺀다). 뒤로 가기가 한 번 헛돌 수 있다.
 *
 * 주의할 점 두 가지
 *   1. history.go는 바로 끝나지 않는다. 몇 ms 뒤에 popstate가 온다. 그 사이(traversing)에 창이 열리면
 *      새 칸을 쌓지 않고 기다렸다가, 신호가 온 뒤에 맞춘다. 기다리지 않으면 늦게 온 신호가 방금 연 창을 닫는다
 *      (바코드 숫자 조회에서 실제로 일어났다).
 *   2. 새로고침하면 이 파일의 변수는 사라지지만 방문 기록의 칸은 남는다. 그래서 칸의 수를 변수로 세지 않고
 *      매번 history.state에서 읽는다.
 *
 * 고칠 때 확인할 테스트: tests/client.test.tsx의 "QA-02" 세 개, tests/tabHistory.test.tsx(QA-11). 실제 브라우저에서도 확인한다(jsdom은 history.go의 지연을 흉내 내지 못한다).
 */

interface Entry { close: () => void; popped: boolean }

// 열려 있는 창. 뒤쪽이 가장 위에 있는 창이다.
const stack: Entry[] = [];
// 우리가 부른 history.go가 아직 끝나지 않았는지
let traversing = false;
let fallback: ReturnType<typeof setTimeout> | undefined;
let listening = false;
// 홈이 아닌 탭에 있을 때 홈으로 돌아가는 함수. 홈에 있으면 null이다(layout/AppShell.tsx가 trackTab으로 알린다).
let goHome: (() => void) | null = null;

const depthOf = (state: unknown): number => {
  const depth = (state as { sheetDepth?: unknown } | null)?.sheetDepth;
  return typeof depth === 'number' ? depth : 0;
};
const labelled = () => depthOf(history.state);
// 탭 겹(0이나 1)과 그 위의 창 겹
const tabLayers = () => (goHome ? 1 : 0);
const wanted = () => tabLayers() + stack.length;

/** 지금 칸의 숫자와 열린 창의 수를 맞춘다. mayGoBack이 false면 칸을 빼지 않는다(같은 시도를 끝없이 되풀이하지 않게). */
function reconcile(mayGoBack = true): void {
  if (traversing) return;
  const extra = labelled() - wanted();
  if (extra < 0) {
    // 모자란 만큼 한 칸씩 쌓는다. 한 칸에 큰 숫자를 적으면, 나중에 그 숫자만큼 뒤로 가다가 앱 밖으로 나갈 수 있다.
    for (let depth = labelled() + 1, top = wanted(); depth <= top; depth++) history.pushState({ sheetDepth: depth }, '');
  } else if (extra > 0 && mayGoBack) {
    traversing = true;
    // 이동을 시작할 때의 칸 숫자. 이동이 끝나면 이보다 작아진다.
    const before = labelled();
    history.go(-extra);
    // popstate 없이 이동이 끝난 경우를 대비해 한 번 확인한다. 칸의 숫자가 시작할 때보다 줄었을 때만 끝난 것으로 본다.
    // (열린 창의 수와 비교하면 안 된다. 이동 중에 창이 열리면 두 수가 우연히 같아져 끝난 것으로 잘못 본다.)
    // 숫자가 그대로면 아직 이동 중이거나 브라우저가 막은 것이다. 이때 끝났다고 치면, 늦게 온 신호가 그 사이에 연 창을 닫거나
    // 이동 위에 이동을 또 얹어 앱을 벗어난다. 그대로 기다리면 다음 popstate에서 스스로 맞춰진다.
    clearTimeout(fallback);
    fallback = setTimeout(() => {
      if (!traversing || labelled() >= before) return;
      traversing = false;
      reconcile(false);
    }, 500);
  }
}

function onPop(event: PopStateEvent): void {
  if (traversing) {
    // 우리가 낸 신호다. 아무것도 닫지 않고, 그 사이에 열린 창이 있으면 칸을 쌓는다.
    clearTimeout(fallback);
    traversing = false;
    reconcile();
    return;
  }
  // 사용자가 누른 뒤로 가기다. 지금 칸보다 위에 있던 창을 위에서부터 닫는다.
  // 브라우저가 이미 칸을 뺐으므로 닫힐 때 다시 빼지 않게 표시한다.
  const depth = depthOf(event.state);
  const home = goHome;
  for (const entry of stack.slice(Math.max(0, depth - tabLayers())).reverse()) {
    entry.popped = true;
    entry.close();
  }
  // 탭 겹까지 내려왔으면 홈으로 간다. 그 칸도 브라우저가 이미 뺐다. 홈이 되면 trackTab(null)이 오고, 겹과 칸의 수가 같아 더 움직이지 않는다.
  if (home && depth < 1) home();
}

function listen(): void {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('popstate', onPop);
}

/**
 * 지금 탭을 알린다. 홈이 아닌 탭이면 홈으로 가는 함수를, 홈이면 null을 준다(layout/AppShell.tsx가 탭이 바뀔 때마다 부른다).
 * 칸은 한 박자 뒤에 맞춘다. 검색 창을 닫으며 탭을 옮기는 것처럼 창과 탭이 한꺼번에 바뀌어도 바뀐 뒤의 겹 수로 한 번만 맞추게 하려는 것이다.
 */
export function trackTab(home: (() => void) | null): void {
  if (typeof window === 'undefined') return;
  listen();
  goHome = home;
  setTimeout(reconcile, 0);
}

/** 창이 열릴 때 부른다. 돌려받은 함수는 창이 닫힐 때(어떤 방법으로 닫히든) 한 번 부른다. */
export function trackSheet(close: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  listen();
  const entry: Entry = { close, popped: false };
  stack.push(entry);
  // 방금 닫힌 창이 남긴 칸이 있으면 숫자가 이미 맞아서 새로 쌓지 않는다(그 칸을 물려받는다).
  reconcile(false);
  return () => {
    const index = stack.indexOf(entry);
    if (index >= 0) stack.splice(index, 1);
    // 닫자마자 다른 창이 열리는 경우(검색 → 결과)가 많아서, 바로 빼지 않고 한 박자 뒤에 맞춘다.
    if (!entry.popped) setTimeout(reconcile, 0);
  };
}

// 창이나 탭 칸 위에서 새로고침했거나 탭이 복원된 경우: 열린 창이 없고 홈에서 시작하는데(탭은 저장하지 않는다) 지금 칸에 숫자만 남아 있다.
// 이때는 뒤로 이동하지 않고 지금 칸의 숫자만 0으로 고친다. 복원된 탭에는 뒤에 칸이 없을 수 있어서,
// 이동을 시도하면 아무 일도 일어나지 않고 '이동 중' 상태로 남아 이후에 연 창이 칸을 얻지 못한다.
// 대신 새로고침한 경우에는 뒤로 가기가 한 번 헛돌 수 있다(남은 칸을 지나가는 것).
if (typeof window !== 'undefined') {
  listen();
  if (labelled() > 0) history.replaceState(null, '');
}
