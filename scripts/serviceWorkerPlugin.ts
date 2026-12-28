/**
 * 빌드할 때 오프라인용 서비스 워커(sw.js)를 만든다.
 * 아래 source의 글자는 브라우저에서 실행되는 코드다. API 응답을 저장하게 바꾸면 오래된 알레르기 정보가 남으므로 바꾸지 않는다.
 */

import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import type { Plugin } from 'vite';

/**
 * 아침 체크인 알림(src/worker/push/morning.ts)을 받는 부분. 알림에 내용이 없으므로 문구는 여기서 정한다.
 * 누르면 열린 앱 창을 앞으로 가져오거나 새로 열고, 주소의 #checkin으로 홈을 연다(client/App.tsx). 2026-12-28 전에는 피부 로그를 열었다.
 * 확인할 테스트: tests/push.test.ts의 "서비스 워커의 알림 처리"
 */
export const PUSH_WORKER_SOURCE = `self.addEventListener('push', (e) => e.waitUntil(self.registration.showNotification('스킨패스', { body: '오늘 아침 피부는 어떤가요? 체크인을 남겨 주세요.', icon: '/icon-192.png', tag: 'checkin' })));
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  // 열린 창을 옮기지 못하면(이 서비스 워커가 맡지 않은 창 등) 새 창을 연다. 옮기기의 결과를 기다려야 실패를 안다.
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (list) => {
    const open = list.find((c) => 'focus' in c);
    if (open) {
      try { await open.navigate('/#checkin'); return await open.focus(); } catch (error) { /* 아래에서 새로 연다 */ }
    }
    return self.clients.openWindow('/#checkin');
  }));
});
`;

/** 빌드 결과 파일 목록을 담은 서비스 워커를 만든다. API 응답은 저장하지 않는다. */
export function serviceWorker(): Plugin {
  return {
    name: 'skinpass-service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      // 404.html은 미리 담지 않는다. 서버가 이 주소를 200으로 주지 않아(다른 주소로 돌리거나 404), 하나라도 실패하면 설치 전체가 실패한다.
      const publicFiles = readdirSync('public').filter((f) => !f.startsWith('_') && !f.startsWith('.') && f !== '404.html');
      // 글꼴 조각(woff2, 92개·3MB)은 미리 받지 않는다. 설치할 때 휴대폰 데이터를 많이 쓴다. 쓸 때 받아 FONTS에 저장한다.
      const files = ['/', ...Object.keys(bundle).filter((f) => f !== 'index.html' && !f.endsWith('.woff2')), ...publicFiles].map((f) => (f.startsWith('/') ? f : `/${f}`));
      const digest = createHash('sha256').update(JSON.stringify(files));
      const html = bundle['index.html'];
      if (html?.type === 'asset') digest.update(html.source);
      const version = digest.digest('hex').slice(0, 12);
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `const CACHE = 'skinpass-${version}';
const FONTS = 'skinpass-fonts-local';
const FILES = ${JSON.stringify(files)};
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== FONTS).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin === location.origin && url.pathname.startsWith('/assets/') && url.pathname.endsWith('.woff2')) {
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
${PUSH_WORKER_SOURCE}`,
      });
    },
  };
}
