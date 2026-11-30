/**
 * 검수 입력 화면을 여는 명령.
 */

import { randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { createReviewServer } from './reviewServer.ts';

// 사용법: npm run data:review  (이 컴퓨터에서만 열리며 Ctrl+C로 끝낸다)
const token = randomBytes(24).toString('hex');
const server = createReviewServer('data/review/pending.json', token);
server.listen(0, '127.0.0.1', () => console.log(`http://127.0.0.1:${(server.address() as AddressInfo).port}/#token=${token}`));
