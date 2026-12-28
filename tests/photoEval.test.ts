// 모델 후보를 시험하는 도구(scripts/photo-eval.ts). 유제품이 든 음식을 놓친 것을 가장 먼저 본다.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { photoProblem, scoreEval } from '../scripts/photo-eval.ts';

describe('scoreEval', () => {
  it('놓친 것, 잘못 알린 것, 읽지 못한 수, 걸린 시간의 가운데 값', () => {
    expect(scoreEval([
      { file: 'a.jpg', dairy: true, result: 'not_seen', ms: 900 },
      { file: 'b.jpg', dairy: true, result: 'seen', ms: 1200 },
      { file: 'c.jpg', dairy: true, result: 'maybe', ms: 1000 },
      { file: 'd.jpg', dairy: false, result: 'seen', ms: 3000 },
      { file: 'e.jpg', dairy: false, result: null, ms: 400 },
      { file: 'f.jpg', dairy: true, result: 'not_seen', ms: 1100 },
    ])).toEqual({ missed: ['a.jpg', 'f.jpg'], falseAlarm: ['d.jpg'], unreadable: 1, medianMs: 1050, total: 6 });
    expect(scoreEval([])).toEqual({ missed: [], falseAlarm: [], unreadable: 0, medianMs: null, total: 0 });
  });
});

describe('photoProblem', () => {
  it('앱이 보내는 모양(1.5MB보다 작은 JPEG)이 아니면 이유를 말한다', () => {
    expect(photoProblem(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBeNull();
    expect(photoProblem(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toContain('JPEG');
    const big = new Uint8Array(1_500_000);
    big.set([0xff, 0xd8, 0xff]);
    expect(photoProblem(big)).toContain('1.5MB');
  });
});

describe('photo-eval 실행', () => {
  it('제공자가 없으면 그렇게 말하고 종료 코드 1', () => {
    const dir = mkdtempSync(join(tmpdir(), 'photo-eval-'));
    writeFileSync(join(dir, 'answers.json'), JSON.stringify([{ file: 'a.jpg', dairy: true, name: '카페라떼' }]));
    const env = { ...process.env, PHOTO_PROVIDER: '', PHOTO_API_KEY: '' };
    let code = 0;
    let output = '';
    try {
      execFileSync(process.execPath, ['scripts/photo-eval.ts', dir], { env, encoding: 'utf8', stdio: 'pipe' });
    } catch (error) {
      const e = error as { status: number; stdout: string; stderr: string };
      code = e.status;
      output = e.stdout + e.stderr;
    }
    expect(code).toBe(1);
    expect(output).toContain('제공자');
  });
});
