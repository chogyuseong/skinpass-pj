# 베타 참가자 포장지 사진 받기 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 베타 참가자에게 포장지 사진을 받아 검수에 쓰는 절차를 문서로 정한다(코드 없음).

**Architecture:** 새 문서 하나(`docs/launch/사진제보받기.md`)와 기존 문서 세 곳의 링크·한 줄 규칙.

**Tech Stack:** Markdown

**Spec:** `docs/superpowers/specs/2026-12-10-photo-submission-design.md`

## Global Constraints
- 사진 한 세트(한 사람)로는 1차 검수와 "우유 있음" 확정까지만. "우유 표시 없음"의 2차는 실물 포장지나 다른 사람이 보낸 사진으로만
- 보관은 저장소 밖 `~/Desktop/skinpass-photos/<바코드>/`, 입력 뒤 30일 안에 삭제
- 받는 방법은 카카오톡 1:1
- 사진 세 장: 바코드, 원재료명, 알레르기 표시(주의 문구 포함)

## Review Focus
1. 바코드 사진 없이 원재료만 온 경우: 바코드를 모르면 입력하지 않는다(다른 상품으로 잘못 연결됨)
2. 같은 바코드의 사진을 두 사람이 보낸 경우: 2차 검수의 근거가 될 수 있다
3. 사진의 원재료와 알레르기 표시가 서로 다른 경우: 엄격한 쪽(우유 있음)을 따른다
4. 만 14세 미만 참가자의 사진: 받지 않는다(베타테스트.md 모집 기준)
5. 참가자가 사진 삭제를 요청한 경우: 바로 지우고 목록에 적는다

---

### Task 1: 사진 받기 문서와 링크

**Files:**
- Create: `docs/launch/사진제보받기.md`
- Modify: `docs/launch/베타테스트.md`(2. 모집 "받을 것"), `docs/launch/데이터확보계획.md`("무엇부터" 1, "늘리는 방법"), `docs/decisions/0002-검수기반-유제품판정.md`("결정"에 사진 규칙 한 줄)

- [ ] **Step 1:** 새 문서에 안내문(복사해 보낼 글), 찍는 법, 받는 법, 보관·삭제, 검수 규칙(Global Constraints와 Review Focus 1~5), 목록 양식(표: 바코드, 받은 날, 보낸 사람 표시, 1차 날짜, 2차 날짜·근거, 삭제한 날)을 쓴다
- [ ] **Step 2:** 세 문서에 링크와 한 줄 규칙을 넣는다
- [ ] **Step 3:** 확인: `grep -rn "사진제보받기" docs` 가 세 곳 이상, 결정 0002에 "사진" 규칙 한 줄
- [ ] **Step 4:** 커밋
