# 기준 사진 '자동' 버튼 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 기준 사진 화면의 '자동' 버튼(A)이 그 장면 슬라이더에 작가 평소 손을 따른 자동 값을 넣는다.

**Architecture:** 새 엔진 모듈 `wsnap/autoref.py`가 (1) 사진에서 원재료를 재고(`observe`), (2) 보정값을 적용한 뒤 상태를 재서 작가 기록 한 줄을 만들고(`measure`), (3) 기록을 기본값과 섞어 프로필을 만들고(`profile`), (4) 프로필과 원재료로 슬라이더 값을 푼다(`solve`). 엔진 API `/zones`가 장면마다 `auto`를 돌려주고, `PUT reference`가 작가 기록을 남긴다. 화면은 버튼이 `z.auto`를 슬라이더에 넣는다.

**Tech Stack:** Python 3.13·numpy(엔진, unittest), Node(서버, node --test), Next 16(화면).

**Spec:** `03_web/docs/superpowers/specs/2026-12-09-auto-reference-design.md`

## Global Constraints

- 시작 값은 지금처럼 카메라 그대로. 자동 값은 버튼(A)으로만. 체험(trial)만 처음부터 자동 값.
- 외부 모델·데이터셋 안 씀. 고객 사진은 서버에서만, 숫자만. 작가 기록 파일에는 숫자만.
- 기록은 작가 id가 있을 때, '저장하고 다음 장면' 저장일 때만(사진만 바꾸기·체험은 안 남김). `looks._user_dir(None)`에 쓰지 않음.
- 프로필 = 최근 30줄 항목별 중앙값, 기본값 쪽으로 n/(n+5) 섞기.
- 색온도 섞기: 피부·흰 곳 차이 ≤ 15미레드면 피부, 크면 중간. 흰 곳이 회색보다 푸르면 회색까지만. 틴트 ±15. 노출 −2~+2, p99가 프로필보다 0.5스톱 넘게 밝으면 줄임. 얼굴 폭 2% 이상일 때만 얼굴 밝기.
- 슬라이더 범위는 `engineapi.put_reference`의 `lim`.
- 커밋은 대표님이 요청할 때만.

## Review Focus

1. 얼굴은 있는데 사람 분리 파일(masks)이 없는 사진 → 피부 없음으로 보고 흰 곳·카메라로 계산, 오류 없음.
2. 카메라 색온도 정보가 없는 사진(`cct` None) → `auto`는 스타일 값만(노출은 계산, 색온도·틴트는 비움), 오류 없음.
3. 프로필 파일이 깨졌거나 없음 → 기본값 프로필.
4. 같은 결혼식·같은 장면을 여러 번 저장 → 기록 한 줄만(바뀐 값으로).
5. 아주 어두운/아주 밝은 기준 사진 → 노출 −2~+2 안, 하이라이트·섀도는 슬라이더 범위 안.

---

### Task 1: 엔진 — 자동 값 계산과 작가 기록

**Files:**
- Create: `02_prototype/wsnap/autoref.py`
- Modify: `02_prototype/wsnap/engineapi.py` (`zones`가 `user` 받아 `auto` 더함; `put_reference`가 `user` 기록·`ref_only`·`auto`)
- Test: `02_prototype/tests/test_autoref.py`

**Interfaces:**
- Produces:
  - `observe(conn, work: Path, pid: int) -> dict` — 키 `cct`, `skin`(선형 RGB 3개 또는 None), `white`(선형 RGB 또는 None), `face`((밝기, 폭) 또는 None), `median`, `p99`.
  - `measure(obs: dict, s: dict) -> dict` — 작가 기록 한 줄: `skin_rb`, `skin_gm`, `skin_ev`, `white_mired`, `p99_ev`, `shift_mired`(카메라 대비 옮긴 미레드), 스타일 키 9+9개(`contrast highlights shadows saturation sharpen vignette` + `cb_*`), `cct`. 못 재는 항목은 None.
  - `DEFAULT_PROFILE: dict` — `measure`와 같은 키(Task 2에서 값을 채움; 그 전에는 설계 문서의 스타일 값 + 임시 피부·흰 곳 값).
  - `profile(rows: list[dict]) -> dict` — 최근 30줄 중앙값과 `DEFAULT_PROFILE`을 n/(n+5)로 섞음.
  - `solve(obs: dict, prof: dict) -> dict` — 슬라이더 값(`toneui.DEFAULT` 키).
  - `load_rows(user: str) -> list[dict]`, `record(user: str, wedding: str, zone: int, row: dict) -> None` — `_user_dir(user)/tone_profile.json`, (wedding, zone)이 같으면 바꿈.
  - `zone_autos(conn, work: Path, user: str | None) -> dict[int, dict]` — 장면마다 `solve(observe(기준 사진), profile(load_rows(user) or []))`, 결혼식 DB `tone_auto(zone, ref_id, prof_key, settings)`에 두고 기준 사진·프로필이 같으면 다시 씀.

- [ ] **Step 1: 실패하는 테스트** (`observe` 없이 숫자 obs로)
  - `test_solve_hits_profile_targets`: 피부·흰 곳이 같은 빛을 가리키는 obs(3200K 카메라, 노란 낀 피부·흰색) → `m = measure(obs, solve(obs, P))`에서 `abs(m["skin_rb"]-P["skin_rb"]) < 0.02`, `abs(m["skin_ev"]-P["skin_ev"]) < 0.05`, 스타일 키는 P와 같음.
  - `test_skin_white_disagree_takes_middle`: 피부 기준과 흰 곳 기준이 40미레드 어긋나는 obs → 결과 미레드가 두 값 사이 가운데 ±3.
  - `test_no_skin_uses_white` / `test_no_skin_no_white_uses_camera_shift`: 각각 흰 곳 기준 값, `1e6/cct + P["shift_mired"]`.
  - `test_white_never_bluer_than_gray`: 피부가 매우 푸른 값을 원하는 obs → 결과에서 흰 곳 log(R/B) ≥ 0.
  - `test_highlight_cap`: 얼굴이 어두워 노출 +1.5가 필요하지만 p99가 이미 밝은 obs → `m["p99_ev"] <= P["p99_ev"] + 0.5 + 1e-6`.
  - `test_exposure_range` · `test_no_cct_keeps_temp_empty` (Review Focus 2, 5).
  - `test_profile_blend`: 줄 1개 → 그 값 1/6 + 기본값 5/6; 줄 0개 → `DEFAULT_PROFILE`.
  - `test_record_replaces_same_zone` · `test_broken_profile_file_uses_default` (Review Focus 3, 4) — 임시 폴더로 `looks.USER_DIR` 바꿔서.
  - `test_zones_api_has_auto`: `tests/test_thumb_cache.wedding()`(얼굴·사람 분리 없음) → `engineapi.zones` 결과 장면마다 `auto` 있고 `temp`가 숫자 (Review Focus 1).
  - `test_ref_only_does_not_save` · `test_put_reference_records_profile_only_with_user`.
- [ ] **Step 2:** 실패 확인 — `cd 02_prototype && .venv/bin/python -I -m unittest discover -s tests -t .`
- [ ] **Step 3:** 구현. 색온도 → WB 배율은 `toneui.wb_gains`, 피부 기준 색온도는 `toneui.neutral_temp(skin, cct, target=prof["skin_rb"])`, 흰 곳은 `neutral_temp(white, cct, target=log(IVORY 쪽))` 대신 `white_mired`만큼 옮김. 틴트는 `_gm`과 `toneui._TINT_K`로 풂. 하이라이트·섀도는 프로필 값(노출에 따른 추가 조정은 Task 2 채점 뒤 필요하면).
- [ ] **Step 4:** 전체 엔진 테스트 통과.

### Task 2: 대표님 9개 장면으로 채점하고 기본값 정하기

**Files:**
- Create(저장소 밖): `<scratchpad>/autoref/score.py`
- Modify: `02_prototype/wsnap/autoref.py` (`DEFAULT_PROFILE` 값), 설계 문서 '결과' 절

- [ ] **Step 1:** 서버에서(DB는 복사본) 백업의 9개 `tone_settings`(대표님 값)로 지금 결혼식 폴더의 같은 사진을 `observe`·`measure` → 9줄.
- [ ] **Step 2:** 한 장면씩 빼고 8줄 프로필로 `solve` → 대표님 값과 차이(색온도 미레드·노출·틴트), 카메라 그대로와 나란히. 같은 표를 '기록 없음(기본값)'으로도.
- [ ] **Step 3:** 9줄 중앙값을 `DEFAULT_PROFILE`에 적고, 목표(색온도 ≤ 10미레드, 노출 ≤ 0.25, 틴트 ≤ 4) 못 미치면 설계대로 실내 노란 조명(카메라 < 3800K)/자연광 나눠 다시. 고른 값·표를 설계 문서에 적음.

### Task 3: 서버·체험·화면

**Files:**
- Modify: `03_web/server/src/weddings.js` (`GET zones` → `proxy({ withUser: true })`; `putReference`가 `j.user = u.id`)
- Modify: `03_web/server/src/trial.js` (`makeReady`: `{ settings: {} }` → `{ auto: true }`)
- Modify: `03_web/web/src/lib/api.ts` (`Zone.auto?: Settings | null`; `saveReference(id, z, settings, refId?, refOnly?)`)
- Modify: `03_web/web/src/app/w/[id]/(work)/reference/page.tsx` ('자동' 버튼·A 키; `changeRef`는 저장 안 한 장면이면 `refOnly`)
- Modify: `03_web/web/src/components/app/work-shell.tsx` (단축키 목록에 `[["A"], "자동 값 넣기"]`)
- Test: `03_web/server/test/api.test.js`(zones 요청에 user가 붙음, trial 저장 본문이 `{auto:true}`), `03_web/web` `npm test`

- [ ] **Step 1:** 서버 테스트 먼저(가짜 엔진이 받은 경로·본문 확인) → 실패 확인 → 고침 → `cd 03_web/server && npm test` 통과.
- [ ] **Step 2:** 화면: 버튼은 슬라이더 칸 맨 위, 지금 값 == `z.auto`(자동 값 키 전부 같음)이면 눌린 모양, `z.auto` 없으면 비활성. 누르면 되돌리기 한 단계(`useUndo`가 이미 값 변화를 기록). `cd 03_web/web && npx tsc --noEmit && npx eslint src && npm test` 통과.

### Task 4: 올리고 기록 채우기

- [ ] **Step 1:** 서버에 작업 없는지 확인 → `bash 03_web/deploy/push.sh root@64.176.229.34`.
- [ ] **Step 2:** 기록 채우기: 서버 DB(`weddings` 표의 주인)로 결혼식마다 저장된 `tone_settings`를 `observe`·`measure`·`record`(작가 id = 주인). 대표님 계정에는 백업의 9개 장면도.
- [ ] **Step 3:** `/zones`에 `auto`가 나오는지 엔진에서 확인, 대표님께 채점 표와 함께 보고.
