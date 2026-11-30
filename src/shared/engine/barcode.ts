/** EAN-8·EAN-13 검증 숫자까지 맞는지 확인한다. */
export function isEan(code: string): boolean {
  if (!/^(?:\d{8}|\d{13})$/.test(code)) return false;
  const sum = [...code].reverse().reduce((total, digit, i) => total + Number(digit) * (i % 2 ? 3 : 1), 0);
  return sum % 10 === 0;
}

export const normalizeBarcode = (code: string) => (/^\d{12}$/.test(code) ? `0${code}` : code);
