# 장면 나누기 시간 순서 우선 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 장면(구역)을 촬영 순서로 이어진 시간대로만 만들어, 다른 시간·장소 사진이 한 장면에 섞이지 않게 한다.

**Architecture:** `wsnap/tone.py` `zones()`에서 장면(5분 공백) 안 나누기를 KMeans(빛만)에서 '다듬은 특징값의 이분 분할 + 이웃 합치기'로 바꾼다. 나머지(색 없는 카메라, camfix, 기준 사진, 색 없는 사진 넣기)는 그대로. 서버의 베타 결혼식은 새 `engine.rezone()`으로 장면만 다시 나눈다.

**Tech Stack:** Python 3.13, numpy, sqlite3, unittest (`02_prototype`).

**Spec:** `03_web/docs/superpowers/specs/2026-12-09-time-first-scenes-design.md`

## Global Constraints

- 고객 사진은 열지 않는다. 비교는 DB 숫자만. 시험 결혼식 DB는 **복사본**으로 돌린다(`zones()`가 `tone_zone`을 지우고 다시 씀).
- 다듬기 앞뒤 7장(`SEG_SMOOTH = 7`), 끊는 기준 2.0(`SEG_TH = 2.0`), 한쪽 최소 25장(`SEG_MIN = 25`) — 비교 뒤 바꿀 수 있음.
- 이웃 합치기 기준은 지금 값: 색온도 30미레드(`MERGE_MIRED`), 밝기 1스톱(`MERGE_EV`).
- 장면 번호는 촬영 순서.
- 커밋은 대표님이 요청할 때만.

## Review Focus

1. 한두 장만 빛이 튀는 사진(카메라 자동 WB 흔들림) → 장면을 끊지 않음.
2. 결혼식이 50장 미만이라 끊을 수 없는 경우 → 한 장면, 오류 없음.
3. 촬영 시각 없는 사진 → 지금처럼 빠지지 않고 어딘가 장면에 들어감.
4. 플래시 사진이 섞인 덩어리 → 지금처럼 플래시/아닌 것으로 나뉨(두 조각이 시간상 섞이는 유일한 예외).
5. 기준 사진은 장면마다 정확히 1장.

---

### Task 1: 시간 순서 나누기

**Files:**
- Modify: `02_prototype/wsnap/tone.py` (상수 `SEG_*`, 새 `_segments`, `_merge_adjacent`, `zones()` 안쪽 루프; `_ev_split`·`_time_split`·`_merge_close`와 KMeans·silhouette import 제거)
- Test: `02_prototype/tests/test_time_scenes.py` (새), `02_prototype/tests/test_zones_nowb.py` (기대값이 바뀌면 고침)

**Interfaces:**
- Produces: `_segments(members: list[dict]) -> list[list[dict]]` — 촬영 순서 목록(각 dict에 `x: np.ndarray`)을 이어진 덩어리들로. `_merge_adjacent(groups: list[list[dict]]) -> list[list[dict]]` — 바로 이웃한 덩어리만 합침.

- [ ] **Step 1: 실패하는 테스트 작성** (`make_db`는 `test_zones_nowb.py` 것을 가져다 씀)
  - `test_interleaved_light_stays_one_scene`: 같은 시간대 60장, 색온도가 3200K·5000K로 한 장씩 번갈아 → `구역 == 1`.
  - `test_light_change_splits_in_time_order`: 0~10분 40장 3200K·밝기 6, 10~20분 40장 5000K·밝기 3(공백 1분 미만) → 구역 2, 구역 0의 사진은 모두 구역 1보다 먼저 찍힘.
  - `test_zones_are_contiguous`: 위 두 경우와 세 구간(A→B→A 빛) 경우 모두, 촬영 순서로 놓았을 때 구역 번호가 바뀌는 횟수 == 구역 수 − 1. 세 구간 A→B→A는 구역 3(떨어진 시간대는 합치지 않음).
  - `test_single_spike_does_not_split`: 60장 중 2장만 밝기 +4스톱 → 구역 1.
  - `test_small_wedding_one_zone`: 20장, 빛 두 가지 → 구역 1, 오류 없음.
  - `test_one_ref_per_zone`: 위 모든 경우 `is_ref=1` 수 == 구역 수.

- [ ] **Step 2: 실행해서 실패 확인**
  Run: `cd 02_prototype && .venv/bin/python -I -m unittest discover -s tests -t . -v`
  Expected: 새 테스트 중 `interleaved`·`contiguous`가 FAIL(지금은 빛으로 갈라짐).

- [ ] **Step 3: 구현**
  - `_segments`: 특징값을 앞뒤 `SEG_SMOOTH`장 중앙값으로 다듬고, 덩어리 `[a,b)`에서 `k`마다 `‖median(S[a:k]) − median(S[k:b])‖`를 구해 `d·sqrt((k−a)(b−k)/(b−a))`가 가장 큰 `k`를 고름. `d ≥ SEG_TH`이고 양쪽 ≥ `SEG_MIN`이면 끊고 양쪽에 다시 적용.
  - `_merge_adjacent`: 지금 `_merge_close`의 비교(색온도 미레드 중앙값, 밝기 중앙값)를 **바로 이웃한 쌍**에만.
  - `zones()`: 장면마다 `groups = [t for g in _merge_adjacent(_segments(members)) for t in _flash_split(g)]`. 구역 번호는 그룹의 첫 촬영 시각 순. `border`: 그룹 처음·끝 `SEG_SMOOTH`장 중 이웃 그룹 중앙값에 더 가까운 사진. 기준 사진 고르기는 그대로.
  - 모듈 맨 위 설명 문단에서 '구역: 장면 안에서 (색온도·틴트·밝기)로 1~4개 군집'을 새 방식으로 고침.

- [ ] **Step 4: 전체 엔진 테스트 통과 확인**
  Run: 위와 같음. Expected: 모두 OK(`test_zones_nowb.py`는 구역 수 기대값만 필요하면 고침 — 장면 2·사진 수·기준 사진 조건은 유지).

### Task 2: 지금 방식과 비교하고 숫자 맞추기

**Files:**
- Create(저장소 밖): `<scratchpad>/scenes/compare.py`

**Interfaces:**
- Consumes: 바꾸기 전 `tone.py`(`git show HEAD:02_prototype/wsnap/tone.py`를 스크래치에 `tone_old.py`로), 새 `tone.zones`.

- [ ] **Step 1:** `work/건A`·`건B`·`건C`의 `wsnap.db`를 스크래치로 복사해 두 방식으로 각각 돌리고 표로 출력: 장면 수 / 장면당 시간 조각 수(합) / 장면 중앙 색온도에서 30미레드 넘게 벗어난 사진 비율.
- [ ] **Step 2:** 베타 결혼식은 서버에서 같은 스크립트를 DB 복사본(`/root/scenes/`)으로 돌림.
- [ ] **Step 3:** 장면이 결혼식당 12개를 넘거나 섞임 비율이 지금보다 10%p 넘게 늘면 `SEG_TH`·`SEG_MIN`을 바꿔 다시. 고른 값과 표를 설계 문서 '확인' 절 아래에 적음.

### Task 3: 서버의 베타 결혼식 다시 나누기

**Files:**
- Modify: `02_prototype/wsnap/engine.py` (새 `rezone`)
- Test: `02_prototype/tests/test_time_scenes.py`

**Interfaces:**
- Produces: `engine.rezone(work: Path) -> dict` — `tone.zones()`를 다시 돌리고 장면에 묶인 값(`tone_settings`, `tone_pred`, `tone_fix`, `tone_fix_queue`)을 지움. `tone.zones()`의 결과 dict를 돌려줌.

- [ ] **Step 1: 테스트** `test_rezone_clears_scene_values`: 결혼식 DB에 `tone_settings`·`tone_fix_queue` 행을 넣고 `rezone` → 두 표가 비어 있고 `tone_zone`의 사진 수는 그대로.
- [ ] **Step 2:** 실패 확인 → 구현 → 통과 확인(Task 1과 같은 명령).
- [ ] **Step 3:** `push.sh`로 올리고, 서버에서 `sudo -u wsnap /srv/wsnap/venv/bin/python -I -c "import sys; sys.path.insert(0,'/srv/wsnap/app/engine'); from pathlib import Path; from wsnap import engine; print(engine.rezone(Path('/srv/wsnap/data/work/wktnezain3537')))"`. 엔진 API를 다시 켜서(캐시) 장면 목록이 바뀌었는지 `/zones`로 확인.
- [ ] **Step 4:** 대표님께 새 장면 목록(시간대·장수)을 보여 드리고 화면에서 확인을 부탁함.
