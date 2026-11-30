/**
 * 같은 바코드가 연달아 인식되는 것을 막는다. 시간을 인자로 받아 테스트하기 쉽게 했다.
 */

const DEBOUNCE_MS = 1500;

/** 같은 바코드는 1.5초 이상 보이지 않아야 다시 받고, 다른 바코드는 마지막 인식 1.5초 뒤부터 받는다. */
export function createBarcodeGate() {
  let code = '';
  let seenAt = -Infinity;
  let acceptedAt = -Infinity;
  return {
    accept(next: string, now: number): boolean {
      const blocked = next === code ? now - seenAt < DEBOUNCE_MS : now - acceptedAt < DEBOUNCE_MS;
      if (next === code) seenAt = now;
      if (blocked) return false;
      code = next;
      seenAt = now;
      acceptedAt = now;
      return true;
    },
    /** 카메라를 다시 켰을 때 여전히 비추고 있는 상품이 바로 열리지 않게 한다. */
    resume(now: number) { seenAt = now; },
  };
}
