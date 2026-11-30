/**
 * 바코드 형식 검사. 서버의 등록 요청과 데이터 수집 도구가 함께 쓴다.
 */

/** EAN-8·EAN-13 검증 숫자까지 맞는지 확인한다. */
export function isEan(code: string): boolean {
  if (!/^(?:\d{8}|\d{13})$/.test(code)) return false;
  const sum = [...code].reverse().reduce((total, digit, i) => total + Number(digit) * (i % 2 ? 3 : 1), 0);
  return sum % 10 === 0;
}

export const normalizeBarcode = (code: string) => (/^\d{12}$/.test(code) ? `0${code}` : code);
