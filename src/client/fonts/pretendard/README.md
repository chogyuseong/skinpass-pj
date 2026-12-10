# Pretendard 1.3.9 (가변, 동적 부분 글꼴)

npm `pretendard@1.3.9`의 `dist/web/variable/pretendardvariable-dynamic-subset.css`와 `woff2-dynamic-subset/`, `dist/LICENSE.txt`를 그대로 복사했다(2026-12-10).
전에는 jsDelivr에서 받았다. 앱에 넣은 이유: 외부로 접속 정보가 나가지 않고, 첫 연결이 하나 줄고, 오프라인에서도 같은 글꼴이 나온다.
패키지 전체(압축 해제 97MB)를 의존성으로 두면 npm ci가 느려져 필요한 파일만 둔다.

- 라이선스: SIL Open Font License 1.1(LICENSE.txt). 글꼴 파일을 바꾸지 않고 함께 배포한다.
- 불러오는 곳: src/client/main.tsx. Vite가 woff2를 assets/로 옮기고 이름에 해시를 붙인다.
- 서비스 워커는 woff2를 미리 받지 않는다(92개, 3MB). 화면에 필요한 조각만 쓸 때 받아 저장한다(scripts/serviceWorkerPlugin.ts).
- 버전을 바꿀 때: 같은 세 가지를 새 버전으로 덮어쓰고 이 파일의 버전을 고친다.
