<div align="center">

<img src="public/icon-192.png" width="88" alt="스킨패스 아이콘">

# 스킨패스

**먹기 전에 무엇이 들었는지 확인하고, 내 피부 기록과 함께 보는 모바일 웹앱(PWA)**

[![CI](https://github.com/chogyuseong/skinpass-pj/actions/workflows/ci.yml/badge.svg)](https://github.com/chogyuseong/skinpass-pj/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20D1-F38020?logo=cloudflare&logoColor=white)

[**데모 열기**](https://skinpass-staging.guseong-family.workers.dev) · [설계 결정](docs/decisions) · [개발 안내](docs/개발안내.md) · [QA 보고서](QA_REPORT.md)

</div>

<table>
  <tr>
    <td><img src="docs/images/home.png" alt="홈: 먹기 전에 확인, 아침 피부 체크인"></td>
    <td><img src="docs/images/result.png" alt="상품 결과: 많이 든 성분과 근거가 된 원재료"></td>
    <td><img src="docs/images/dining.png" alt="카페·외식: 우유 없이 주문하는 법"></td>
    <td><img src="docs/images/report.png" alt="트리거 리포트: 식단과 피부 기록 비교"></td>
  </tr>
  <tr>
    <td align="center"><b>홈</b><br>확인과 체크인</td>
    <td align="center"><b>결과</b><br>많이 든 성분과 근거</td>
    <td align="center"><b>카페·외식</b><br>우유 없이 주문하는 법</td>
    <td align="center"><b>리포트</b><br>식단과 피부의 관계</td>
  </tr>
</table>

<sub>로컬에서 실행한 실제 화면입니다. 결과와 리포트에 쓰인 식단·피부 기록은 예시로 만든 값입니다.</sub>

## 왜 만들었나

유제품이나 특정 성분을 피하려는 사람은 두 가지가 어렵습니다.

1. **들었는지 알기 어렵습니다.** 우유는 탈지분유, 유청, 카세인나트륨 같은 이름으로 적히고, 외식 메뉴에는 원재료표가 없는 경우가 많습니다.
2. **내 피부와 관련이 있는지 알기 어렵습니다.** 기억에 기대면 우연을 원인으로 착각하기 쉽습니다.

스킨패스는 앞의 문제를 원재료 해석으로, 뒤의 문제를 기록과 통계 검정으로 풉니다. 그리고 **모르는 것은 모른다고 말하는 것**을 기능만큼 중요하게 다룹니다.

## 주요 기능

| 기능 | 내용 |
|---|---|
| **바코드·이름 검색** | 바코드, 한글 이름, 초성(`ㅅㄹㅁ`), 영문, 줄임말(`스벅`)로 상품과 메뉴를 찾습니다 |
| **성분 결과** | 유제품, 당류, 흰쌀·밀가루, 기름·지방을 나눠 보여 주고, 근거가 된 원재료를 함께 표시합니다 |
| **카페·외식** | 29개 브랜드 메뉴 118개. 유제품이 든 메뉴에는 "우유 없이 주문"이나 "대신 고르기"를 붙입니다 |
| **내가 피하는 것** | 초콜릿, 견과류 등을 고르거나 직접 적으면 결과에서 알려 줍니다 |
| **트리거 리포트** | 체크인 14번부터 24~72시간 전 식단과 피부 상태를 비교합니다 |
| **유제품 쉬기 8주** | 평소 2주와 쉬기 6주의 피부 기록을 나란히 봅니다 |
| **피부 사진 비교** | 두 날의 사진을 나란히 봅니다. 사진은 기기 밖으로 나가지 않습니다 |
| **PWA** | 홈 화면 설치, 오프라인 동작, 아침 체크인 알림(웹 푸시) |
| **음식 사진** `준비 중` | 화면, 판정, 서버 API까지 구현했습니다. AI 모델 연결은 법률 검토 뒤로 미뤘고 지금은 예시만 보입니다 |

## 핵심 설계

### 1. "없음"은 사람이 두 번 확인했을 때만 말한다

이 앱에서 가장 나쁜 오류는 우유가 든 상품을 없다고 하는 것입니다. 그래서 유제품 완전 차단 모드에서 글자 해석은 "있음"을 찾는 데만 쓰고, 찾지 못하면 "없음"이 아니라 "확인되지 않음"으로 답합니다.

| 판정 | 조건 |
|---|---|
| 유제품 차단 | 검수, 원재료 엔진, 안전망 중 **하나라도** 우유를 찾거나 의심 |
| 우유 표시 없음 | 다른 날 **두 번** 포장지로 확인, 183일 이내, 비춘 바코드와 일치, 이후 신고 없음, 엔진도 찾지 못함을 **모두** 만족 |
| 확인되지 않음 | 나머지 전부 |

상품 하나를 검수하는 비용이 커지지만, 불편보다 사고를 막는 쪽을 골랐습니다. → [결정 0002](docs/decisions/0002-검수기반-유제품판정.md) · [`dairyVerdict.ts`](src/shared/engine/dairyVerdict.ts)

### 2. 우연을 원인처럼 보여 주지 않는다

초기의 트리거 분석은 차이의 크기만 봤습니다. 식단과 피부가 **무관한** 가상 기록으로 재 보니 27~44%에서 트리거가 떴습니다. 네 축을 함께 보정하는 순열 검정(max-statistic, 2,000회)과 최소 체크인 14번 조건을 넣고 다시 쟀습니다.

| 가상 기록 | 체크인 14번 | 28번 | 56번 |
|---|---:|---:|---:|
| 무관함, 날마다 독립: **잘못 띄운 비율** | 1.7% | 1.5% | 0.9% |
| 무관하지만 트러블이 며칠씩 이어짐: **잘못 띄운 비율** | 4.5% | 8.4% | 6.6% |
| 실제로 영향이 큼: **찾아낸 비율** | 26% | 62% | 94% |

대신 기록이 적을 때는 실제 영향도 놓치기 쉽습니다. 며칠씩 이어지는 트러블에서는 오류가 더 잦아, 결과 옆에 "원인을 확정하는 결과가 아닙니다"를 항상 보입니다. → [점수와 검정의 근거](docs/scoring-rationale.md) · [`correlationEngine.ts`](src/shared/engine/correlationEngine.ts)

### 3. 건강 기록은 서버로 보내지 않는다

계정이 없고 식단, 체크인, 피부 사진은 브라우저 저장소에만 있습니다. 서버에 남는 것은 날짜별 사용·오류 횟수, 등록을 요청하거나 신고한 바코드, 알림을 켠 경우의 구독 주소와 시각입니다. 기기를 바꾸면 내보내기로 옮겨야 하는 불편을 감수한 선택입니다. → [결정 0003](docs/decisions/0003-기록은-기기에만.md) · [결정 0004](docs/decisions/0004-익명-사용횟수.md)

### 4. AI는 읽기만 하고, 판정은 코드가 한다

음식 사진에서 모델의 역할은 이름, 재료, 영양 범위를 정해진 형식으로 답하는 것까지입니다. 유제품 판정과 점수는 테스트할 수 있는 순수 함수가 맡습니다. 모델은 `PhotoProvider` 인터페이스로 분리해, 업체를 바꿔도 판정 규칙이 바뀌지 않습니다. → [결정 0006](docs/decisions/0006-사진-중심과-모델자리.md) · [모델 붙이는 법](docs/photo-provider.md)

## 구조

```mermaid
flowchart LR
  subgraph Device["사용자 기기"]
    UI["React PWA"]
    Local[("localStorage<br/>식단 · 체크인")]
    IDB[("IndexedDB<br/>피부 사진")]
    SW["서비스 워커<br/>오프라인 · 알림"]
  end
  subgraph Shared["src/shared"]
    Engine["순수 함수 엔진<br/>채점 · 판정 · 검정 · 검색"]
    Seed["내장 상품 · 메뉴"]
  end
  subgraph Edge["Cloudflare"]
    API["Workers + Hono"]
    D1[("D1")]
    Cron["Cron<br/>아침 알림"]
  end
  UI --> Local
  UI --> IDB
  UI --> Engine
  UI -->|"/api"| API
  API --> Engine
  API --> D1
  Cron --> D1
  Cron -->|"웹 푸시"| SW
  Engine --- Seed
```

- **앱과 서버가 같은 엔진을 씁니다.** 채점과 판정이 `src/shared` 한곳에 있어 양쪽 결과가 어긋나지 않습니다.
- **서버가 없어도 핵심 기능이 돕니다.** 내장 데이터를 먼저 보여 주고 D1 정보로 갱신합니다.
- **오래된 판정을 캐시하지 않습니다.** 서비스 워커는 화면 파일만 저장하고 API 응답은 저장하지 않습니다.

| 영역 | 기술 |
|---|---|
| 화면 | React 19, TypeScript 7, Tailwind CSS 4, Zustand, TanStack Query, ZXing |
| 서버 | Cloudflare Workers, Hono, D1(SQLite), Cron Triggers, Web Push(VAPID) |
| 검증·빌드 | Zod, Vitest, Testing Library, Vite, GitHub Actions |

## 품질

- **테스트 2,265개**(파일 52개, 2026-12-31 모두 통과). 우유 표기 누락, 날짜 넘김, 서버 오류, 화면 동작에 더해 분석이 우연을 잘못 띄우는 비율까지 검사합니다.
- **CI**가 `main` 푸시와 풀 리퀘스트마다 타입 검사, 테스트, 빌드, 의존성 취약점을 확인합니다.
- **실제 브라우저 QA**에서 11건을 찾아 10건을 고쳤습니다. 남은 1건은 뒤로 가기 동작입니다. [QA 보고서](QA_REPORT.md)에 재현 방법과 원인이 있습니다.
- **보안:** 같은 출처만 허용하는 CSP, 쓰기 요청의 출처 검사와 호출 제한, Zod 입력 검증을 적용했습니다. 요청 주소와 IP가 담긴 호출 기록은 남기지 않습니다.
- **접근성:** 색은 색각 이상에서의 구분과 글자 대비를 [스크립트](scripts/measure-palette.ts)로 재서 정했고, 기준을 어기면 테스트가 실패합니다.

## 실행

Node.js 22.18 이상이 필요합니다. API 키나 데이터베이스는 없어도 됩니다.

```bash
git clone https://github.com/chogyuseong/skinpass-pj.git
cd skinpass-pj
npm install
npm run build && npm run dev:worker   # http://localhost:8787
```

```bash
npm run typecheck && npm test && npm run build   # 검증
```

화면을 고칠 때는 `npm run dev:worker`와 `npm run dev`를 함께 켭니다. 데이터 추가, 알림 설정, 배포는 [개발 안내](docs/개발안내.md)에 있습니다.

## 폴더

```text
src/
├─ client/     화면, 기기 저장소, 카메라
├─ shared/     앱과 서버가 함께 쓰는 엔진, 데이터, 타입
└─ worker/     API, D1 저장소, 푸시 알림, 사진 모델 연결부
tests/         단위, 화면, 서버 테스트
db/            D1 스키마, 시드, 마이그레이션
scripts/       상품 검수 도구, 모의실험, 백업, 배포
docs/          설계 결정, 점수 근거, 운영, 출시 준비
```

## 현재 단계와 한계

스테이징에 배포한 **베타 준비 단계**이며, 실제 사용자는 아직 없습니다.

- **데이터:** 상품 226개 중 177개는 브랜드 없는 제품 유형 예시이고, 포장지로 직접 검수한 상품은 아직 0개입니다. 그래서 "우유 표시 없음"은 지금 나오지 않습니다. 외식 메뉴도 공개 정보로 추정한 값입니다.
- **점수:** 배점은 문헌이나 전문가 자문으로 뒷받침되지 않은 어림값입니다. 숫자마다 근거가 있는지를 [문서](docs/scoring-rationale.md)로 공개합니다.
- **기기:** iPhone 확인은 진행 중이고 Android 실기기는 확인하지 않았습니다.

다음 순서는 실기기 확인과 법률 검토, 상품 50개 검수, 지인 베타(10~20명, 2주)입니다. → [출시 로드맵](docs/launch/출시로드맵.md)

> [!IMPORTANT]
> 스킨패스는 의료 서비스가 아니며 진단, 치료, 예방 효과를 말하지 않습니다. 알레르기가 있다면 반드시 실제 포장지와 매장에서 확인하세요.

## 문서

| 궁금한 것 | 문서 |
|---|---|
| 왜 이렇게 만들었나 | [설계 결정 6건](docs/decisions) |
| 점수와 통계의 근거 | [점수의 근거](docs/scoring-rationale.md) |
| 코드 위치, 데이터 추가, 배포 | [개발 안내](docs/개발안내.md) |
| 백업, 복원, 점검 | [운영 안내](docs/operations.md) |
| 지금 상태와 날짜별 진행 | [현재 상태](현재상태.md) · [작업일지](작업일지.md) |

## 데이터와 라이선스 고지

일부 상품 정보는 [Open Food Facts](https://world.openfoodfacts.org)(ODbL)에서 가져왔습니다. 글꼴은 Pretendard(OFL)이며, 사용한 패키지와 글꼴의 라이선스는 [`public/licenses.txt`](public/licenses.txt)에 있습니다.
