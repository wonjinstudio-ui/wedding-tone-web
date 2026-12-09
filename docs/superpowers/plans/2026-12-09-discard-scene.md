# 버려질 장면 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 흔들림·초점 의심과 조명이 안 터져 어두운 사진을 '버려질 장면'에 모아 톤 작업·다운로드에서 빼고, 작가가 살릴 수 있게 한다.

**Architecture:** 장면 나누기(`tone.zones`)가 맨 앞에서 버릴 사진을 정해 `review`에 `drop`/`source='auto:blur|auto:dark'`로 적고, 나누기·검수·기준 사진에서 뺀 뒤 시간상 가장 가까운 장면 번호만 붙인다. 엔진 `GET /discards`가 목록을, 기존 `PUT /decisions`가 살리기(`keep`)를 맡는다. 화면은 기준 사진 장면 목록 맨 아래 '버려질 장면'.

**Tech Stack:** Python(unittest), Node(node --test), Next 16.

**Spec:** `03_web/docs/superpowers/specs/2026-12-09-discard-scene-design.md`

## Global Constraints
- 다운로드에서 빠짐(review drop, 워커 export `skip="drop"` 그대로).
- 작가가 정한 기록(source='web')은 건드리지 않음. 자동 기록은 다시 나눌 때 새로 계산하되 살린 것(`decision='keep'`)은 그대로.
- 어두움: 앞뒤 60초 안 다른 사진 4장 이상, 그 중앙값보다 3스톱 이상 어둡고, 절반 이상이 3스톱 이상 밝음.
- 작은 결혼식 규칙과 무관(버리기는 크기와 상관없이). 다만 남는 사진이 0장이면 버리지 않음.
- 눈 감김 판정 없음.

## Review Focus
1. 전체 확인에서 버린 사진의 X(제외 풀기)를 누름 → 다시 나눌 때 또 버려지면 안 됨 → `put_decision(None)`이 자동 기록이면 `keep`으로.
2. 장면 하나가 전부 버릴 사진 → 그 사진들은 옆 장면 번호로, 빈 장면 없음.
3. 이미 작가가 '남기기'(web keep)한 흐린 사진 → 자동으로 버리지 않음.
4. 다시 나누기 두 번 → 자동 기록이 두 배로 쌓이지 않음.
5. 직접 맞추기 표본에 버린 사진이 안 나옴.

---

### Task 1: 엔진 — 버릴 사진 정하기·장면에서 빼기·목록·살리기
**Files:** Modify `02_prototype/wsnap/tone.py`(`_dark_ids(rows) -> set[int]`, `zones` 앞부분), `wsnap/engineapi.py`(`discards(w) -> {"items":[{id,name,reason,zone,decision}]}`, 라우트, `put_decision`), `wsnap/toneui.py`(`sample`가 review drop 제외). Test: `02_prototype/tests/test_discard.py`.
- [ ] 테스트: 어두운 컷 묶음이 버려지고 장면을 만들지 않음, `review` 행 source `auto:dark`; 흐린 컷(cull.flags blur) → `auto:blur`; web keep은 그대로; 두 번 나눠도 행 수 같음; 살린 것(keep) 유지; 전부 버릴 사진인 장면 없음; `discards` 목록; `put_decision(None)` on auto → keep; `sample`에 drop 없음.
- [ ] 실패 확인 → 구현 → 전체 엔진 테스트 통과.

### Task 2: 서버·화면
**Files:** `03_web/server/src/weddings.js`(`GET ${W}/discards` proxy), `server/test/api.test.js`; `web/src/lib/api.ts`(`Discard` 타입, `api.discards`), `web/src/components/app/discard-view.tsx`(새: 격자·살리기/버리기·Enter/X), `reference/page.tsx`(목록 맨 아래 항목, 열면 가운데·오른쪽 교체, 슬라이더 단축키 끔).
- [ ] 서버 테스트 → 구현 → `npm test`. 웹 `tsc`·`eslint`·`npm test`.

### Task 3: 결혼식 4건 재기·올리기·베타 다시 나누기
- [ ] 건A·B·C·베타 복사본으로 버린 장수·장면 수·시간. 저장한 장면 0인지 확인 후 올리고 베타 다시 나누기.
