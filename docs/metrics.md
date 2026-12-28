# 사용 지표

서버가 모으는 것은 `usage_events`(날짜, 이벤트 이름, 횟수)뿐입니다. 왜 이것만 모으는지는 [결정 0004](decisions/0004-익명-사용횟수.md)를 봅니다.
날짜는 한국 날짜(UTC+9)입니다. 기기의 "하루 한 번 열었음"도 기기 시각의 날짜로 나누므로 한국에서 쓰면 같은 기준입니다.

## 이벤트
| 이름 | 언제 | 보내는 곳 |
|---|---|---|
| `open_new` | 이 기기에서 처음 연 날, 하루 한 번 | `src/client/main.tsx` → `lib/usage.ts`의 `trackOpen` |
| `open_return` | 전에 연 적 있는 기기가 그날 처음 열 때 | 위와 같음 |
| `scan_found` | 바코드(카메라 또는 숫자 입력)로 등록된 상품을 찾아 보여 줌 | `components/scanner/ScannerView.tsx` |
| `scan_missing` | 바코드(카메라 또는 숫자 입력)가 등록되지 않음 | 위와 같음 |
| `search` | 이름 검색 요청의 결과를 받음. 입력이 멈출 때마다 요청하므로 검색 한 번에 여러 번 셀 수 있음 | `components/layout/AppShell.tsx` |
| `log_saved` | 식단을 기록함(상품·메뉴·직접 기록). 되돌리기를 눌러도 빼지 않음 | `store/useSkinPassStore.ts`의 `addLog` |
| `checkin_saved` | 피부 체크인을 남김. 같은 날 상태를 바꾸거나 지난 날을 채워도 셈 | 위 파일의 `checkIn` |
| `break_started` | 유제품 쉬기 8주를 시작함. 끝난 뒤 새로 시작해도 셈 | 위 파일의 `startBreak` |
| `dairy_saved` | 유제품을 먹었는지 답함. 같은 날 답을 바꾸거나 지난 날을 채워도 셈. 답의 내용은 보내지 않음 | 위 파일의 `answerDairy` |
| `photo_example` | 음식 사진 결과의 예시를 엶. 사진 읽기가 준비되기 전에도 셈 | `components/photo/PhotoView.tsx` |
| `skin_photo_saved` | 피부 사진을 이 기기에 저장함(같은 날 바꿔도 셈). 이름만 보내고 사진, 날짜, 장 수는 보내지 않음 | `components/skinPhoto/SkinPhotoCapture.tsx` |
| `photo_read` | 음식 사진을 보내 읽은 답을 받음(음식, 포장지, 알아보지 못함 모두). 사진과 답의 내용은 보내지 않음 | 위와 같음 |

- 한 번 연 동안 이름마다 20번까지만 보냅니다. 한 주소에서 1분에 120번을 넘는 요청은 세지 않습니다.
- 모든 기록 지우기를 한 기기는 다음에 열 때 `open_new`로 셉니다.

이름을 더하려면 `src/shared/usage/events.ts`, 이 표, 개인정보 안내(`PrivacySheet.tsx`), `docs/legal/privacy-draft.md`를 함께 고칩니다.

## 판단에 쓰는 지표
| 지표 | 계산 | 무엇을 알려 주나 | 베타 목표(제안) |
|---|---|---|---|
| 일일 사용 기기 | `open_new + open_return` | 규모 | 베타 인원의 50% 이상 |
| 재방문 비중 | `open_return / (open_new + open_return)` | 다시 오는지 | 2주차에 70% 이상 |
| **바코드 적중률** | `scan_found / (scan_found + scan_missing)` | 데이터가 충분한지. 가장 중요 | 50% 이상 |
| 기록 전환 | `log_saved / scan_found` | 결과를 보고 행동하는지 | 30% 이상 |
| 체크인 습관 | `checkin_saved / open_return` | 72시간 분석이 돌 만큼 쓰는지 | 50% 이상 |
| 쉬기 시작 비율 | `break_started / open_new` | 처음 온 사람이 8주 쉬기를 해 볼 만하다고 보는지 | [정하지 않음] |
| 매일 답 | `dairy_saved / open_return` | 다시 온 날 유제품 질문에 답하는지. 비교가 돌려면 쉬는 6주에 21일 이상 답해야 함 | [정하지 않음] |

바코드 적중률이 낮으면 기능보다 데이터가 먼저입니다. `product_requests`에서 많이 요청된 바코드부터 채웁니다.

## 보는 법
    scripts/ops-report.sh skinpass-staging staging   # 최근 7일 사용 횟수가 함께 나옵니다

직접 보려면:

    npx wrangler d1 execute skinpass-staging --env staging --remote --command \
      "SELECT day, name, event_count FROM usage_events WHERE day >= date('now','-14 days') ORDER BY day, name"

개발 중(`npm run dev`)에는 보내지 않습니다. 직원·검수자의 사용도 섞이므로 베타 시작 날짜를 기록해 두고 그 뒤만 봅니다.
