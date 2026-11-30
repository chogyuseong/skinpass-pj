/**
 * 열린 창(ui/Sheet.tsx)과 브라우저의 뒤로 가기를 연결한다.
 *
 * 왜 필요한가: 창을 열어도 주소가 바뀌지 않아서, 휴대폰의 뒤로 가기를 누르면 창이 닫히는 대신 앱을 벗어났다.
 *
 * 생각하는 방법: 방문 기록의 칸마다 "이 칸까지 창이 몇 개 열려 있는지"(sheetDepth)를 적어 둔다.
 * 지금 칸에 적힌 숫자(labelled)와 실제로 열린 창의 수(stack.length)를 맞추는 것이 이 파일이 하는 일의 전부다.
 *   - 창이 더 많으면: 칸을 하나 쌓는다(주소는 그대로).
 *   - 칸이 더 많으면(버튼이나 ESC로 닫은 경우): history.go로 남은 칸을 뺀다.
 *   - 사용자가 뒤로 가기를 누르면: 브라우저가 이전 칸으로 가면서 popstate를 보낸다. 그 칸의 숫자보다 많이 열린 창을 닫는다.
 *
 * 주의할 점 두 가지
 *   1. history.go는 바로 끝나지 않는다. 몇 ms 뒤에 popstate가 온다. 그 사이(traversing)에 창이 열리면
 *      새 칸을 쌓지 않고 기다렸다가, 신호가 온 뒤에 맞춘다. 기다리지 않으면 늦게 온 신호가 방금 연 창을 닫는다
 *      (바코드 숫자 조회에서 실제로 일어났다).
 *   2. 새로고침하면 이 파일의 변수는 사라지지만 방문 기록의 칸은 남는다. 그래서 칸의 수를 변수로 세지 않고
 *      매번 history.state에서 읽는다.
 *
 * 고칠 때 확인할 테스트: tests/client.test.tsx의 "QA-02" 세 개. 실제 브라우저에서도 확인한다(jsdom은 history.go의 지연을 흉내 내지 못한다).
 */

interface Entry { close: () => void; popped: boolean }

// 열려 있는 창. 뒤쪽이 가장 위에 있는 창이다.
const stack: Entry[] = [];
// 우리가 부른 history.go가 아직 끝나지 않았는지
let traversing = false;
let fallback: ReturnType<typeof setTimeout> | undefined;
let listening = false;

const depthOf = (state: unknown): number => {
  const depth = (state as { sheetDepth?: unknown } | null)?.sheetDepth;
  return typeof depth === 'number' ? depth : 0;
};
const labelled = () => depthOf(history.state);

/** 지금 칸의 숫자와 열린 창의 수를 맞춘다. mayGoBack이 false면 칸을 빼지 않는다(같은 시도를 끝없이 되풀이하지 않게). */
function reconcile(mayGoBack = true): void {
  if (traversing) return;
  const extra = labelled() - stack.length;
  if (extra < 0) {
    // 모자란 만큼 한 칸씩 쌓는다. 한 칸에 큰 숫자를 적으면, 나중에 그 숫자만큼 뒤로 가다가 앱 밖으로 나갈 수 있다.
    for (let depth = labelled() + 1; depth <= stack.length; depth++) history.pushState({ sheetDepth: depth }, '');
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
  for (const entry of stack.slice(depthOf(event.state)).reverse()) {
    entry.popped = true;
    entry.close();
  }
}

function listen(): void {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('popstate', onPop);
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

// 창 칸 위에서 새로고침했거나 탭이 복원된 경우: 열린 창이 없는데 지금 칸에 숫자만 남아 있다.
// 이때는 뒤로 이동하지 않고 지금 칸의 숫자만 0으로 고친다. 복원된 탭에는 뒤에 칸이 없을 수 있어서,
// 이동을 시도하면 아무 일도 일어나지 않고 '이동 중' 상태로 남아 이후에 연 창이 칸을 얻지 못한다.
// 대신 새로고침한 경우에는 뒤로 가기가 한 번 헛돌 수 있다(남은 칸을 지나가는 것).
if (typeof window !== 'undefined') {
  listen();
  if (labelled() > 0) history.replaceState(null, '');
}
