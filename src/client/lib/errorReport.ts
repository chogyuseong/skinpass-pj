/**
 * 화면 오류를 서버에 알린다. 개인정보가 섞이지 않도록 보내는 값을 이 파일에서 제한한다.
 */

export interface ErrorReport { name: string; source: string }

/** 오류 메시지에는 사용자가 입력한 내용이 섞일 수 있어 종류와 코드 위치만 남긴다. */
export function toReport(error: unknown): ErrorReport {
  if (!(error instanceof Error)) return { name: 'Error', source: 'unknown' };
  const frame = /\/assets\/([\w.-]{1,50}\.js)(?:\?[^:\s]*)?:(\d{1,7}):(\d{1,7})/.exec(error.stack ?? '');
  return {
    name: /^[A-Za-z]{1,40}$/.test(error.name) ? error.name : 'Error',
    source: frame ? `${frame[1]}:${frame[2]}:${frame[3]}` : 'unknown',
  };
}

export function createReporter(send: (report: ErrorReport) => void, limit = 5) {
  const seen = new Set<string>();
  return (error: unknown) => {
    try {
      const report = toReport(error);
      const key = `${report.name}|${report.source}`;
      if (seen.has(key) || seen.size >= limit) return;
      seen.add(key);
      send(report);
    } catch {
      // 오류 보고가 또 다른 오류를 만들지 않게 한다.
    }
  };
}

export const reportError = createReporter((report) => {
  if (!import.meta.env.PROD) return;
  void fetch('/api/errors', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify(report) }).catch(() => undefined);
});
