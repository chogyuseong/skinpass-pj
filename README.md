<div align="center">

<img src="public/icon-192.png" width="88" alt="스킨패스 아이콘">

# 스킨패스

**먹기 전에 무엇이 들었는지 확인하고, 내 피부 기록과 함께 보는 모바일 웹앱(PWA)**

[![CI](https://github.com/chogyuseong/skinpass-pj/actions/workflows/ci.yml/badge.svg)](https://github.com/chogyuseong/skinpass-pj/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20D1-F38020?logo=cloudflare&logoColor=white)

[**데모 열기**](https://skinpass-staging.guseong-family.workers.dev) · [설계와 문제 해결](docs/설계와문제해결.md) · [개발 안내](docs/개발안내.md) · [QA 보고서](QA_REPORT.md)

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
    <td align="center"><b>리포트</b><br>식단과 피부 기록 비교</td>
  </tr>
</table>

<sub>로컬에서 실행한 실제 화면이며, 식단·피부 기록은 예시입니다.</sub>

## 주요 기능

| 기능 | 내용 |
|---|---|
| **먹기 전 확인** | 바코드, 이름, 초성으로 찾아 유제품·당류·흰쌀·기름을 근거 원재료와 함께 표시 |
| **카페·외식 300개** | 우유 없이 주문하는 법과 대신 고를 메뉴 안내 |
| **트리거 리포트** | 식단과 피부 기록을 통계 검정으로 비교 |
| **유제품 쉬기 8주** | 쉬기 전과 후의 피부 기록 비교 |
| **설치형 웹앱** | 오프라인 동작, 아침 체크인 알림 |

## 문제 해결

| 문제 | 해결 | 결과 |
|---|---|---|
| 무관한 음식을 원인으로 잘못 표시 | 순열 검정 도입 | **27~44% → 1.7%** ¹ |
| 우유를 못 찾으면 "없음"으로 오해 | 판정을 3단계로 분리 | 근거 없는 "없음" 제거 |
| 물방울 애니메이션의 CPU 부담 | 합성만 쓰는 구조로 변경 | **22% → 2%** ² |
| 메뉴 300개로 탭이 느려짐 | 화면 밖 렌더링 생략 | **0.4초 → 0.16초** ³ |

<sub>¹ 무관한 가상 기록에서 잘못 띄운 비율(체크인 14번) · ² CPU 4배 저속, 메인 스레드 · ³ CPU 6배 저속</sub>

[자세한 과정 보기 →](docs/설계와문제해결.md)

## 구조

<img src="docs/images/architecture.svg" alt="구조: React PWA는 기록을 기기 저장소에 두고 /api로 Workers API와 D1을 쓴다. Cron은 서비스 워커로 아침 알림을 보낸다. 앱과 서버는 src/shared의 같은 엔진을 쓴다. 배포는 main 푸시, 자동 검사, 배포 스크립트, D1 백업과 변경, Workers 배포 순서다">

## 기술 스택

| 영역 | 기술 |
|---|---|
| **화면** | React 19 · TypeScript 7 · Tailwind CSS 4 · Zustand · TanStack Query |
| **서버** | Cloudflare Workers · Hono · D1 · Web Push |
| **품질** | Vitest(테스트 2,445개) · Zod · GitHub Actions |

## 실행

```bash
npm install
npm run build && npm run dev:worker   # http://localhost:8787
```

<sub>Node.js 22.18 이상. API 키와 데이터베이스 없이 실행됩니다.</sub>

<details>
<summary><b>폴더 구성</b></summary>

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

</details>

## 현재 상태

베타 준비 단계이며 실제 사용자는 아직 없습니다. 점수는 어림값이고, 상품 데이터는 예시와 추정이 많습니다. [자세히](현재상태.md)

> [!IMPORTANT]
> 의료 서비스가 아닙니다. 알레르기가 있다면 실제 포장지와 매장에서 확인하세요.

<sub>데이터: [Open Food Facts](https://world.openfoodfacts.org)(ODbL) · [메뉴 출처](docs/메뉴출처.md) · [사진 출처](docs/사진출처.md) · [라이선스](public/licenses.txt)</sub>
