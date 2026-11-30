/**
 * 빌드와 테스트 설정. 화면 테스트는 파일 첫 줄의 @vitest-environment jsdom으로 환경을 바꾼다.
 */

import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { serviceWorker } from './scripts/serviceWorkerPlugin.ts';

export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorker()],
  server: { proxy: { '/api': 'http://localhost:8787' } },
  test: { include: ['tests/**/*.test.{ts,tsx}'], environment: 'node' },
});
