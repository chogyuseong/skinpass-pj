/**
 * 빌드할 때 오프라인용 서비스 워커(sw.js)를 만든다.
 * 아래 source의 글자는 브라우저에서 실행되는 코드다. API 응답을 저장하게 바꾸면 오래된 알레르기 정보가 남으므로 바꾸지 않는다.
 */

import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import type { Plugin } from 'vite';

/** 빌드 결과 파일 목록을 담은 서비스 워커를 만든다. API 응답은 저장하지 않는다. */
export function serviceWorker(): Plugin {
  return {
    name: 'skinpass-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      // 404.html은 미리 담지 않는다. 서버가 이 주소를 200으로 주지 않아(다른 주소로 돌리거나 404), 하나라도 실패하면 설치 전체가 실패한다.
      const publicFiles = readdirSync('public').filter((f) => !f.startsWith('_') && !f.startsWith('.') && f !== '404.html');
      const files = ['/', ...Object.keys(bundle).filter((f) => f !== 'index.html'), ...publicFiles].map((f) => (f.startsWith('/') ? f : `/${f}`));
      const digest = createHash('sha256').update(JSON.stringify(files));
      const html = bundle['index.html'];
      if (html?.type === 'asset') digest.update(html.source);
      const version = digest.digest('hex').slice(0, 12);
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `const CACHE = 'skinpass-${version}';
const FONTS = 'skinpass-fonts';
const FILES = ${JSON.stringify(files)};
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== FONTS).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin === 'https://cdn.jsdelivr.net') {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(FONTS).then((c) => c.put(e.request, copy))); }
      return res;
    })));
  } else if (url.origin !== location.origin || url.pathname.startsWith('/api/')) {
    return;
  } else if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).catch(() => caches.match('/')));
  } else {
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request)));
  }
});
`,
      });
    },
  };
}
