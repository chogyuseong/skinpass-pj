/**
 * 음식 사진 모델 후보를 시험한다(설계 docs/superpowers/specs/2026-12-28-food-photo-design.md 8절).
 * 사용법: PHOTO_PROVIDER=<등록표의 이름> PHOTO_API_KEY=<키> PHOTO_MODEL=<모델> node scripts/photo-eval.ts <폴더>
 *
 * 폴더에는 사진(JPEG)과 answers.json을 둔다: [{ "file": "a.jpg", "dairy": true, "name": "카페라떼" }]
 * 사진은 앱이 보내는 모양과 같게 긴 변 1280px, 1.5MB보다 작은 JPEG로 미리 줄여 둔다. 아니면 하나도 보내지 않고 멈춘다.
 * dairy는 그 음식에 유제품이 실제로 들었는지(사람이 확인한 답)다. 사진 하나씩 서버와 같은 readPhoto로 부르고 판정도 앱과 같게 낸다.
 *
 * 가장 먼저 보는 것은 유제품이 든 음식을 "보이지 않음"(not_seen)이라고 한 수다. 이 앱의 가장 나쁜 오류다.
 * "있을 수도"(maybe)는 놓친 것으로 세지 않는다. 화면이 사용자에게 알리기 때문이다.
 * 등록표(src/worker/photo/registry.ts)가 비어 있으면 아무것도 보내지 않고 종료 코드 1로 끝낸다.
 * 확인할 테스트: tests/photoEval.test.ts(scoreEval과 제공자가 없을 때)
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { InsufficientLabelDataError, analyzeFoodSkinLoad } from '../src/shared/engine/skinLoadEngine.ts';
import { analyzeMealItem, defaultOn } from '../src/shared/photo/mealAnalysis.ts';
import type { PhotoReading } from '../src/shared/photo/reading.ts';
import { DEFAULT_PROFILE } from '../src/shared/types/domain.ts';
import { readPhoto } from '../src/worker/photo/readPhoto.ts';
import { resolveProvider } from '../src/worker/photo/registry.ts';

export type EvalResult = 'seen' | 'maybe' | 'not_seen';
export interface EvalRow { file: string; dairy: boolean; result: EvalResult | null; ms: number }

/** 놓친 것(유제품이 든 것을 not_seen), 잘못 알린 것(유제품이 없는데 seen), 읽지 못한 수, 걸린 시간의 가운데 값. */
export function scoreEval(rows: readonly EvalRow[]) {
  const times = rows.map((r) => r.ms).sort((a, b) => a - b);
  const mid = times.length / 2;
  const medianMs = times.length === 0 ? null : times.length % 2 ? times[Math.floor(mid)]! : (times[mid - 1]! + times[mid]!) / 2;
  return {
    missed: rows.filter((r) => r.dairy && r.result === 'not_seen').map((r) => r.file),
    falseAlarm: rows.filter((r) => !r.dairy && r.result === 'seen').map((r) => r.file),
    unreadable: rows.filter((r) => r.result === null).length,
    medianMs,
    total: rows.length,
  };
}

/** 앱이 보내는 모양(client/lib/imageCompress.ts)이 아닌 사진이면 그 이유. */
export function photoProblem(bytes: Uint8Array): string | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return 'JPEG가 아닙니다';
  return bytes.length >= 1_500_000 ? '1.5MB보다 작게 줄여 주세요(긴 변 1280px)' : null;
}

/** 사진 하나의 유제품 판정. 음식이 여럿이면 가장 강한 것(seen > maybe > not_seen). 읽지 못했으면 null. */
export function dairyOf(reading: PhotoReading): EvalResult | null {
  if (reading.kind === 'none') return null;
  if (reading.kind === 'label') {
    try {
      return analyzeFoodSkinLoad(reading.label, DEFAULT_PROFILE).axes.dairy > 0 ? 'seen' : 'not_seen';
    } catch (error) {
      if (error instanceof InsufficientLabelDataError) return null;
      throw error;
    }
  }
  const kinds = reading.items.map((item) => analyzeMealItem(item, new Set(defaultOn(item))).dairy);
  return kinds.includes('seen') ? 'seen' : kinds.includes('maybe') ? 'maybe' : 'not_seen';
}

async function main(folder: string | undefined) {
  const provider = resolveProvider({ PHOTO_PROVIDER: process.env.PHOTO_PROVIDER, PHOTO_API_KEY: process.env.PHOTO_API_KEY, PHOTO_MODEL: process.env.PHOTO_MODEL });
  if (!provider) {
    console.error('제공자가 없습니다. src/worker/photo/registry.ts에 등록하고 PHOTO_PROVIDER와 PHOTO_API_KEY를 정해 주세요.');
    process.exit(1);
  }
  if (!folder) {
    console.error('사용법: node scripts/photo-eval.ts <폴더>');
    process.exit(1);
  }
  const answers = JSON.parse(readFileSync(join(folder, 'answers.json'), 'utf8')) as { file: string; dairy: boolean; name?: string }[];
  const problems = answers.flatMap((a) => { const p = photoProblem(readFileSync(join(folder, a.file))); return p ? [`${a.file}: ${p}`] : []; });
  if (problems.length > 0) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  const rows: EvalRow[] = [];
  for (const answer of answers) {
    const started = Date.now();
    let result: EvalResult | null = null;
    try {
      const imageBase64 = readFileSync(join(folder, answer.file)).toString('base64');
      result = dairyOf(await readPhoto(provider, { imageBase64, mimeType: 'image/jpeg' }));
    } catch (error) {
      console.warn(answer.file, error instanceof Error ? error.message : 'error');
    }
    rows.push({ file: answer.file, dairy: answer.dairy, result, ms: Date.now() - started });
  }
  const score = scoreEval(rows);
  console.log(`업체: ${provider.vendor}, 사진 ${score.total}장`);
  console.log(`유제품이 든 것을 보이지 않음이라고 한 사진 ${score.missed.length}장: ${score.missed.join(', ') || '-'}`);
  console.log(`유제품이 없는데 보인다고 한 사진 ${score.falseAlarm.length}장: ${score.falseAlarm.join(', ') || '-'}`);
  console.log(`읽지 못한 사진 ${score.unreadable}장, 걸린 시간의 가운데 값 ${score.medianMs ?? '-'}ms`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main(process.argv[2]);
