/**
 * 열린 창(ui/Sheet.tsx)과 브라우저의 뒤로 가기를 연결한다.
 *
 * 왜 필요한가: 창을 열어도 주소가 바뀌지 않아서, 휴대폰의 뒤로 가기를 누르면 창이 닫히는 대신 앱을 벗어났다.
 *
 * 생각하는 방법: 방문 기록의 칸마다 "이 칸까지 창이 몇 개 열려 있었는지"(sheetDepth)를 적어 둔다.
 *   - 창이 열리면 칸을 하나 쌓는다(주소는 그대로). 방금 닫힌 창이 남긴 칸이 있으면 새로 쌓지 않고 그 칸을 물려받는다.
 *   - 뒤로 가기를 누르면 브라우저가 이전 칸으로 가면서 popstate를 보낸다. 그 칸의 숫자보다 많이 열려 있는 창을 닫는다.
 *   - 버튼이나 ESC로 닫으면 칸이 남는다. 잠시 뒤(settle)에도 물려받은 창이 없으면 history.go로 남은 칸을 뺀다.
 *     이때 오는 popstate는 "열린 창 수 = 칸의 숫자"라서 아무것도 닫지 않는다. 따로 세어서 무시할 필요가 없다.
 *
 * 횟수를 세어 무시하는 방식은 쓰지 않는다. 신호가 하나라도 오지 않으면 숫자가 어긋나 뒤로 가기가 계속 먹지 않게 된다.
 *
 * 고칠 때 확인할 테스트: tests/client.test.tsx의 "QA-02".
 */

interface Entry { close: () => void; popped: boolean }

// 열려 있는 창. 뒤쪽이 가장 위에 있는 창이다.
const stack: Entry[] = [];
// 방문 기록에 쌓여 있다고 알고 있는 창 칸의 수
let depth = 0;
let listening = false;

function onPop(event: PopStateEvent): void {
  const state = event.state as { sheetDepth?: unknown } | null;
  const current = typeof state?.sheetDepth === 'number' ? state.sheetDepth : 0;
  depth = current;
  // 지금 칸보다 위에 있던 창을 위에서부터 닫는다. 브라우저가 이미 칸을 뺐으므로 다시 빼지 않게 표시한다.
  for (const entry of stack.slice(current).reverse()) {
    entry.popped = true;
    entry.close();
  }
}

// 닫힌 창이 남긴 칸을 뺀다. 닫자마자 다른 창이 열렸다면 그 창이 칸을 물려받았으므로 뺄 것이 없다.
function settle(): void {
  const extra = depth - stack.length;
  if (extra <= 0) return;
  depth = stack.length;
  history.go(-extra);
}

/** 창이 열릴 때 부른다. 돌려받은 함수는 창이 닫힐 때(어떤 방법으로 닫히든) 한 번 부른다. */
export function trackSheet(close: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  if (!listening) {
    window.addEventListener('popstate', onPop);
    listening = true;
  }
  const entry: Entry = { close, popped: false };
  stack.push(entry);
  if (stack.length > depth) {
    depth = stack.length;
    history.pushState({ sheetDepth: depth }, '');
  }
  return () => {
    const index = stack.indexOf(entry);
    if (index >= 0) stack.splice(index, 1);
    if (!entry.popped) setTimeout(settle, 0);
  };
}
