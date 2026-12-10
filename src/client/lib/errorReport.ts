/**
 * 화면 오류를 서버에 알린다. 개인정보가 섞이지 않도록 보내는 값을 이 파일에서 제한한다.
 *
 * 보내는 값(모두 정해진 모양만, 서버 routes/errors.ts가 다시 검사한다)
 * - name: 오류 종류(TypeError 등)
 * - source: 앱 파일의 코드 위치(index-xxx.js:줄:칸). 모르면 unknown
 * - via: 어디서 잡혔는지. error(window error), rejection(처리하지 않은 Promise), render(화면 그리기)
 * - kind: 던져진 값의 모양. Error가 아니면 source가 unknown이 되므로 원인을 좁히는 데 쓴다(2026-12-09 오류가 unknown이었음)
 * - tab: 그때 보던 탭
 * - version: 앱 파일 이름(빌드마다 바뀜). 어느 배포에서 났는지 안다
 * 오류 메시지는 보내지 않는다. 사용자가 입력한 내용이 섞일 수 있다.
 */

export type ErrorVia = 'error' | 'rejection' | 'render';
export type ValueKind = 'Error' | 'event' | 'string' | 'number' | 'object' | 'null' | 'undefined' | 'other';

export interface ErrorReport { name: string; source: string; via: ErrorVia; kind: ValueKind; tab: string; version: string }
export interface ErrorContext { tab: string; version: string }
/** window error 이벤트에 오류 객체가 없을 때(다른 출처 스크립트, 일부 Safari 오류) 이벤트가 알려 준 위치 */
export interface EventLocation { filename?: string; lineno?: number; colno?: number }

const ASSET = /\/assets\/([\w.-]{1,50}\.js)(?:\?[^:\s]*)?:(\d{1,7}):(\d{1,7})/;
const TABS = new Set(['home', 'scan', 'dining', 'log', 'profile']);

export function valueKind(value: unknown): ValueKind {
  if (value instanceof Error) return 'Error';
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof Event !== 'undefined' && value instanceof Event) return 'event';
  if (typeof value === 'string') return 'string';
  if (typeof value === 'number') return 'number';
  if (typeof value === 'object') return 'object';
  return 'other';
}

/** 이 파일이 들어 있는 앱 파일 이름(index-xxx.js). 개발 중이나 모를 때는 unknown */
export function appVersion(url: string): string {
  return /\/assets\/([\w.-]{1,50}\.js)(?:\?|$)/.exec(url)?.[1] ?? 'unknown';
}

/** 오류 메시지에는 사용자가 입력한 내용이 섞일 수 있어 종류와 코드 위치만 남긴다. */
export function toReport(error: unknown, via: ErrorVia = 'error', context: ErrorContext = { tab: 'unknown', version: 'unknown' }, at?: EventLocation): ErrorReport {
  const kind = valueKind(error);
  const frame = error instanceof Error ? ASSET.exec(error.stack ?? '') : null;
  // 오류 객체가 없으면 이벤트의 파일 위치를 쓴다. 앱 파일(/assets/)일 때만 받는다(확장 프로그램 등은 unknown).
  const fromEvent = !frame && at?.filename ? ASSET.exec(`${at.filename}:${at.lineno ?? 0}:${at.colno ?? 0}`) : null;
  const found = frame ?? fromEvent;
  return {
    name: error instanceof Error && /^[A-Za-z]{1,40}$/.test(error.name) ? error.name : 'Error',
    source: found ? `${found[1]}:${found[2]}:${found[3]}` : 'unknown',
    via,
    kind,
    tab: TABS.has(context.tab) ? context.tab : 'unknown',
    version: /^[\w.-]{1,50}\.js$/.test(context.version) ? context.version : 'unknown',
  };
}

export function createReporter(send: (report: ErrorReport) => void, context: () => ErrorContext = () => ({ tab: 'unknown', version: 'unknown' }), limit = 5) {
  const seen = new Set<string>();
  return (error: unknown, via: ErrorVia = 'error', at?: EventLocation) => {
    try {
      const report = toReport(error, via, context(), at);
      const key = Object.values(report).join('|');
      if (seen.has(key) || seen.size >= limit) return;
      seen.add(key);
      send(report);
    } catch {
      // 오류 보고가 또 다른 오류를 만들지 않게 한다.
    }
  };
}

const VERSION = appVersion(import.meta.url);

/** 탭은 보고할 때 읽는다. 가게(store)를 여기서 불러오지 않도록 main.tsx가 읽는 함수를 넘긴다. */
let currentTab: () => string = () => 'unknown';
export const setTabReader = (read: () => string) => { currentTab = read; };

export const reportError = createReporter((report) => {
  if (!import.meta.env.PROD) return;
  void fetch('/api/errors', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify(report) }).catch(() => undefined);
}, () => ({ tab: currentTab(), version: VERSION }));
