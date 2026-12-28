# 음식 사진: AI 모델 붙이는 법

음식 사진 기능의 화면, 판정, 동의, 한도는 다 만들어져 있고 **모델 자리만 비어 있습니다**. 모델을 고르면 파일 하나와 설정 세 개로 켜집니다. 앱 화면은 다시 만들지 않아도 서버의 답(`GET /api/photo/status`)을 보고 저절로 켜집니다. 왜 이렇게 했는지는 [결정 0006](decisions/0006-사진-중심과-모델자리.md)에 있습니다.

## 1. 모델을 고를 때 볼 것
위에서부터 하나라도 걸리면 다음으로 넘어갑니다.

| 순서 | 볼 것 | 이유 |
|---|---|---|
| 1 | 약관의 나이 조건 | 이 앱은 청소년도 씁니다. 18세 미만이 쓸 만한 앱을 아예 금지하는 업체는 쓸 수 없습니다 |
| 2 | 의료·건강 용도 금지 조항 | 음식 이름과 재료만 묻지만 "피부" 앱이라 걸릴 수 있습니다 |
| 3 | 보낸 사진을 학습에 쓰는지, 사람이 보는지, 얼마나 두는지 | 동의 창과 처리방침에 그대로 적어야 합니다. 무료 등급은 조건이 다른 곳이 많습니다 |
| 4 | 사진을 처리하는 나라 | 국외 이전 고지·동의가 필요할 수 있습니다([법률 검토](launch/법률검토요청.md)) |
| 5 | **유제품이 든 음식을 놓치는 수** | 이 앱의 가장 나쁜 오류입니다. 아래 3번으로 잽니다 |
| 6 | 걸리는 시간 | 서버는 20초까지만 기다립니다. 5초를 넘으면 쓰는 사람이 기다리기 어렵습니다 |
| 7 | 사진 한 장의 값 | 하루 상한(기본 200장)을 곱해 가장 많이 나올 하루 비용을 봅니다 |

## 2. 붙이기
1. `src/worker/photo/providers/이름.ts`를 만듭니다. 하는 일은 `read` 하나입니다. 응답은 검증하지 않고 그대로 돌려줍니다(검증은 `readPhoto.ts`가 합니다).

   ```ts
   import type { ProviderFactory } from '../provider.ts';

   export const example: ProviderFactory = ({ apiKey, model }) => ({
     vendor: '업체 이름',   // 동의 창과 개인정보 안내에 그대로 보입니다
     minAge: 14,            // 업체 약관의 나이 조건. 없으면 null
     async read({ imageBase64, mimeType, instruction, schema, signal }) {
       const response = await fetch('업체의 주소', {
         method: 'POST',
         signal,            // 꼭 넘깁니다. 빠뜨리면 시간 제한 뒤에도 요청이 남습니다
         headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
         body: JSON.stringify({ /* model, instruction, 사진, 응답 형식(schema)을 업체 형식에 맞춰 넣습니다 */ }),
       });
       if (!response.ok) throw new Error(`status ${response.status}`);
       return JSON.parse(/* 답에서 JSON 글자를 꺼냅니다 */);
     },
   });
   ```
2. `src/worker/photo/registry.ts`의 `PROVIDERS`에 한 줄을 더합니다: `이름: example`. 이때 `tests/photoWorker.test.ts`의 "PROVIDERS는 비어 있고" 테스트가 실패하는 것이 정상입니다. 순서와 할 일 전체는 [배포 이어하기](../배포이어하기.md)의 "AI 모델을 고르면 할 일"에 있습니다.
3. `wrangler.toml`의 해당 환경 vars에 `PHOTO_PROVIDER = "이름"`을 넣고, 필요하면 `PHOTO_MODEL`과 `PHOTO_DAILY_LIMIT`도 넣습니다. 환경끼리 설정이 이어지지 않으므로 환경마다 넣습니다.
4. 키를 비밀값으로 넣습니다: `npx wrangler secret put PHOTO_API_KEY --env staging`. 키는 저장소에 적지 않습니다(공개 저장소입니다).
5. 배포한 뒤 `/api/photo/status`가 `{"ready":true,"vendor":"…"}`인지 봅니다.

고치지 않는 것: 지시문(`instruction.ts`)은 모든 모델이 함께 씁니다. 한 모델에 맞춰 고치면 다른 모델과 비교할 수 없게 되므로, 고쳤으면 아래 시험을 다시 합니다.

## 3. 시험하기
폴더 하나에 사진과 `answers.json`을 둡니다. 사진은 저장소에 넣지 않습니다. 사진은 앱이 보내는 모양과 같게 **긴 변 1280px, 1.5MB보다 작은 JPEG**로 미리 줄여 둡니다. 크기가 다르면 걸리는 시간과 값도 달라집니다. 맞지 않는 사진이 하나라도 있으면 도구가 이름을 알리고 아무것도 보내지 않습니다.

```json
[
  { "file": "latte.jpg", "dairy": true, "name": "카페라떼" },
  { "file": "kimchi.jpg", "dairy": false, "name": "김치찌개" }
]
```

```bash
PHOTO_PROVIDER=이름 PHOTO_API_KEY=... PHOTO_MODEL=... node scripts/photo-eval.ts <폴더>
```

유제품이 들었는데 찾지 못한 사진을 맨 먼저 보여 줍니다. 겉으로 보이지 않는 것(크림 파스타, 버터를 넣은 빵, 라떼와 아메리카노)을 일부러 섞습니다. 사진이 적으면 비율은 믿을 수 없으니 목록을 눈으로 봅니다.

## 4. 켜기 전에 끝낼 것
- [ ] 법률 검토: 미성년자 동의, 사진의 국외 이전, 건강 관련 표현([요청서](launch/법률검토요청.md))
- [ ] [개인정보처리방침 초안](legal/privacy-draft.md)의 `[업체]` 칸 채우기
- [ ] 업체의 비용 알림과 사용 한도 설정(앱의 하루 상한과 따로)
- [ ] 스테이징에서 실제 휴대폰으로 사진 찍기, 동의, 결과, 기록까지 확인

## 5. 끄기
`PHOTO_PROVIDER`를 비우고 배포하거나 `npx wrangler secret delete PHOTO_API_KEY --env staging`으로 키를 지웁니다. 앱은 "준비 중"으로 돌아가고, 이미 남긴 기록은 그대로입니다. 이미 앱을 열어 둔 사람은 최대 1시간 동안 사진 버튼이 보일 수 있지만, 눌러도 준비 중이라는 안내가 나오고 사진은 업체로 가지 않습니다.

## 6. 하루 사용량 보기
서버가 모델을 부르려 한 수는 `usage_events`의 `photo_call`에 날짜별로 남습니다(상한을 넘어 막힌 것도 셉니다). `scripts/ops-report.sh`가 최근 7일을 보여 줍니다.
