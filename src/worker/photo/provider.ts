/**
 * 음식 사진을 읽는 모델의 자리(2026-12-28, 결정 docs/decisions/0006). 어떤 모델이든 이 모양 하나로 끼운다.
 *
 * 모델을 붙이는 사람이 하는 일은 셋뿐이다(docs/photo-provider.md).
 *   1. 이 폴더에 파일 하나를 만들어 PhotoProvider를 돌려주는 ProviderFactory를 쓴다. read는 사진과 지시문, 응답 형식을 받아
 *      모델의 답(객체나 JSON 글자)을 그대로 돌려준다. 검증, 시간 제한, 오류 문구는 readPhoto.ts가 한다.
 *   2. registry.ts의 PROVIDERS에 한 줄을 더한다.
 *   3. PHOTO_PROVIDER(등록표의 이름), PHOTO_MODEL을 vars에, PHOTO_API_KEY를 wrangler secret으로 넣는다.
 * 화면, 판정, 동의, 한도는 고치지 않는다.
 *
 * - read는 signal이 중단되면 요청을 끊어야 한다. 끊지 않아도 readPhoto가 시간이 지나면 기다리지 않는다.
 * - read 안에서 사진이나 모델의 답을 로그에 남기지 않는다. 오류에도 넣지 않는다(서버는 오류의 종류만 남긴다).
 * - vendor는 사용자에게 사진을 보내기 전 동의 창에 그대로 보인다. 업체가 바뀌면 앱이 동의를 다시 묻는다.
 * - minAge는 업체 약관의 나이 조건이다. 없으면 null.
 */

export interface PhotoRequest {
  imageBase64: string;
  mimeType: 'image/jpeg';
  /** 모든 모델이 함께 쓰는 지시문(instruction.ts). */
  instruction: string;
  /** 응답 형식(JSON Schema). 맨 위는 한 겹짜리 객체다(shared/photo/reading.ts의 rawPhotoSchema). */
  schema: Record<string, unknown>;
  signal: AbortSignal;
}

export interface PhotoProvider {
  /** 동의 창에 그대로 보이는 업체 이름 */
  vendor: string;
  /** 업체 약관의 나이 조건. 없으면 null */
  minAge: number | null;
  read(request: PhotoRequest): Promise<unknown>;
}

export type ProviderFactory = (config: { apiKey: string; model: string | undefined }) => PhotoProvider;
