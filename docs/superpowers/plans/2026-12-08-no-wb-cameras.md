# 색온도 기록 없는 카메라(소니·후지필름) JPG 받기 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 소니·후지필름 카메라 JPG도 오류 없이 분석되게 해요. 장면은 촬영 시각과 밝기로 나누고, 작가에게 "덜 세밀할 수 있다"를 알려요.

**Architecture:**
- 엔진 `tone.zones()`에 '색 없이 나누기'를 더해요. 화이트밸런스 배율이 있는 사진이 절반 미만이면 특징값을 밝기 하나로 써요. 그 뒤 단계는 그대로예요.
- `worker.py`는 이 경우 오류 대신 경고를 남겨요.
- 웹은 두 가지를 해요:
  - 올리기 전 확인에서 소니·후지를 따로 알려요.
  - 체험 결과 화면에 엔진 경고를 보여 줘요.

**Tech Stack:** Python 3.13(`02_prototype/.venv`, numpy, scikit-learn, 표준 `unittest`), Node API(`03_web/server`, `node --test`), Next.js 16.4(`03_web/web`, `node --test` 순수 TS 시험).

**Spec:** `03_web/docs/superpowers/specs/2026-12-08-no-wb-cameras-design.md`

## Global Constraints

- 캐논·니콘 결혼식(색 정보가 절반 이상)의 `tone_zone` 결과는 한 장도 바뀌면 안 돼요.
- 고객 사진과 작업 DB는 저장소에 넣지 않아요:
  - `02_prototype/work`, `03_web/devdata`, `web/public/devfake`는 git 밖이에요.
  - `devdata` 내용은 열지 않아요. 예외는 로그인 스크립트 안에서 `devdata/test-accounts.txt`를 읽는 것뿐이에요.
  - 비밀번호와 가입자 이름은 출력하지 않아요.
- 회귀 확인 스크립트는 `02_prototype/work/건*/wsnap.db`를 쓰므로 스크래치(`/private/tmp/claude-501/s/058174188852/scratchpad/nowb/`)에만 둬요.
- 파이썬은 `02_prototype/.venv/bin/python -I`로 돌려요.
- 화면 문구는 해요체로 써요. 정해진 용어(장면·기준 사진·직접 맞추기·적용)만 쓰고, '구역'·'기준 컷'은 새 문구에 쓰지 않아요.
- 커밋과 푸시는 대표님이 시킬 때만 해요. 각 태스크는 작업 트리에 변경을 남기고 끝나요.
- 엔진이 바뀌면 돌고 있는 작업 처리기(worker)와 엔진 API(8790)를 다시 띄워야 새 코드가 쓰여요(Task 3).

## Review Focus

1. **캐논 주 바디 + 소니 보조 바디가 딱 반반인 결혼식:** 지금 동작 그대로 가야 해요. 색 있는 쪽으로 나누고, 소니 사진은 가까운 시각의 장면에 넣어요. 기준은 "절반 미만이면 색 없이"예요. → Task 1 `test_half_keeps_colour_mode`
2. **소니 사진에 노출값(LightValue)이 없어 `scene_ev`가 모두 NULL:** 오류 없이 시간으로만 나뉘어야 해요. → Task 1 `test_nowb_without_ev`
3. **촬영 시각이 없는 사진이 섞인 색 없는 결혼식:** 오류 없이 모든 사진이 `tone_zone`에 들어가야 해요. → Task 1 `test_nowb_missing_time`
4. **체험에 캐논과 소니 사진을 섞어 올림:** 소니 줄이 보여야 하고, 소니 사진도 짝으로 세야 해요. → Task 2 trial-check 시험
5. **예전에 소니로 실패한 결혼식을 '다시 시도':** `read_light_jpg`가 색온도 빈 사진을 다시 읽고, 이번엔 장면 나누기가 끝나야 해요. → Task 3 실제 확인 4단계

---

### Task 1: 엔진 — 색 없이 장면 나누기와 경고

**Files:**
- Modify: `02_prototype/wsnap/tone.py` (`zones()`, 지금 211–310행)
- Modify: `02_prototype/wsnap/worker.py` (지금 100–110행)
- Create: `02_prototype/tests/__init__.py` (빈 파일), `02_prototype/tests/test_zones_nowb.py`
- Scratch (저장소 밖): `/private/tmp/claude-501/s/058174188852/scratchpad/nowb/regress.py`

**Interfaces:**
- Produces: `tone.zones(conn) -> dict`가 지금 키에 더해 `"색 정보 없이 나눔": bool`을 돌려줘요. `engine.prepare(...)["zones"]`로 worker에 와요.
- Produces: worker `prepare` 결과의 `warnings: list[str]`에 아래 '색 없는 경고' 문장이 들어가요(Task 2가 화면에 보여 줌).

- [ ] **Step 1: 바꾸기 전 기준 결과 저장(회귀 확인용)**

  `regress.py`를 만들어요.
  - 인자 `save` 또는 `check`를 받아요.
  - `02_prototype/work/건{A,B,C}_jpgonly/wsnap.db`를 각각 스크래치로 `sqlite3.backup` 복사해요. 원본은 건드리지 않아요.
  - 복사본에 `row_factory = sqlite3.Row`를 두고 `tone.zones()`를 돌려요.
  - `{photo_id: [scene, zone, zone_local, border, is_ref]}`를 `nowb/baseline_<건>.json`에 저장하거나(`save`), 저장한 값과 비교해요(`check`).
  - `check`는 추가로 각 복사본에서 `UPDATE light SET wb_r=NULL, wb_b=NULL, cct=NULL` 뒤 `zones()`를 돌려요. 그리고 세 가지를 출력해요:
    - 오류 없이 끝났는지
    - 모든 사진이 `tone_zone`에 있는지
    - 섞임 비율(장면 안 실제 색온도 중앙값에서 30미레드 넘게 벗어난 사진 비율, 실제 색온도는 지우기 전 값)
  - 섞임 계산은 `nowb/spike.py`의 `mixed()`와 같아요.

  Run: `cd "/Users/wonjin/Desktop/reSearch/01_한톤 (HANTONE)/02_prototype" && .venv/bin/python -I /private/tmp/claude-501/s/058174188852/scratchpad/nowb/regress.py save`
  Expected: `baseline_건A_jpgonly.json` 등 파일 3개.

- [ ] **Step 2: 실패하는 단위 시험 쓰기 — `tests/test_zones_nowb.py`**

  도우미 `make_db(tmp, photos)`를 만들어요.
  - `wsnap.db.connect(Path(tmp))`로 스키마를 만들어요.
  - `light` 표는 `jpgsrc.read_light_jpg`와 같은 DDL로, `cull(photo_id, flags, is_best, sharp_z)`는 `cull.py`와 같은 열로 만들어요.
  - `photos` 행은 `(id, stem, capture_time, camera_model)`을 넣어요.
  - `light` 행은 `(wb_r, wb_b, cct, lv, scene_ev)`를 넣어요.

  시험:

  ```python
  def test_nowb_splits_by_time_and_ev(self):
      # 소니 24장: 11:00부터 10초 간격 12장(scene_ev 모두 8.0) + 11:30부터 12장(모두 12.0), 색 정보 모두 NULL
      # (밝기가 모두 같은 값 → KMeans 라벨이 한 종류만 나와도 오류 없어야 함)
      r = tone.zones(conn)
      self.assertTrue(r["색 정보 없이 나눔"])
      self.assertEqual(r["장면"], 2)
      self.assertEqual(conn.execute("SELECT COUNT(*) FROM tone_zone").fetchone()[0], 24)
      self.assertEqual(conn.execute("SELECT COUNT(*) FROM tone_zone WHERE is_ref=1").fetchone()[0], r["구역"])

  def test_nowb_without_ev(self):
      # 위와 같되 scene_ev 모두 NULL → 오류 없이 장면 2, 사진 24장 모두 들어감
  def test_nowb_missing_time(self):
      # 12장 중 3장 capture_time NULL → 12장 모두 tone_zone에 들어감, 예외 없음
  def test_half_keeps_colour_mode(self):
      # 캐논 6장(wb_r 2.0, wb_b 1.5, cct 5200) + 소니 6장(NULL), 같은 5분 안 → "색 정보 없이 나눔" False,
      # 12장 모두 tone_zone에 있음, 소니 6장의 is_ref 0
  def test_colour_mode_unchanged_flag(self):
      # 캐논만 12장 → "색 정보 없이 나눔" False
  ```

  Run: `cd "/Users/wonjin/Desktop/reSearch/01_한톤 (HANTONE)/02_prototype" && .venv/bin/python -I -m unittest discover -s tests -t . -v`
  Expected: FAIL — 첫 세 시험은 `KeyError: '색 정보 없이 나눔'`이거나 tone_zone이 비어요.

- [ ] **Step 3: `tone.zones()` 고치기**
  - 쿼리에서 `WHERE l.wb_r IS NOT NULL`을 빼고 모든 사진을 읽어요.
  - `nowb = sum(r["wb_r"] is not None for r in rows) * 2 < len(rows)`로 정해요.
  - `nowb`가 아니면 `rows`를 `wb_r`이 있는 것만 남겨요. 지금과 같은 결과가 나와야 해요.
  - `nowb`면 다음과 같이 해요:
    - `camfix`를 건너뛰어요.
    - `r["x"] = np.array([ev / EV_UNIT])`로 둬요. `ev`는 지금처럼 `scene_ev`가 없으면 0.0이에요.
    - 나머지 흐름(KMeans·silhouette, `_ev_split`, `_merge_close`, `_time_split`, `_flash_split`, 정렬, 기준 사진)은 그대로예요. `cct`가 None이어도 지금 코드가 이미 0으로 다뤄요.
    - KMeans 루프에 막이 하나 필요해요. 1차원에서는 밝기가 같은 사진이 많으면 라벨이 k종류보다 적게 나올 수 있어요. 그러면 `silhouette_score`가 ValueError를 내요. 그래서 `len(set(km.labels_)) < k`면 `continue`해요. 색 모드에서는 원래 오류가 났을 경우만 바뀌므로 결과가 같아요.
    - 맨 아래 '색 없는 사진 가까운 시각 구역에 넣기'(`extra`)는 `nowb`면 비워요. 이미 모두 `rows`에 들어 있어서예요.
  - 돌려주는 dict:
    - `"색 정보 없이 나눔": nowb`를 더해요.
    - `"조명 정보 없는 컷"`은 `nowb`면 색 정보 없는 사진 수로 둬요.

- [ ] **Step 4: 단위 시험 통과 확인**

  Run: Step 2와 같은 명령.
  Expected: 5 tests OK.

- [ ] **Step 5: 회귀 확인**

  Run: `.venv/bin/python -I /private/tmp/claude-501/s/058174188852/scratchpad/nowb/regress.py check`
  Expected:
  - 건A·B·C 모두 "기준과 같음(0장 다름)"이 나와요.
  - 색을 지운 사본은 오류 없이, 사진이 모두 들어가요.
  - 섞임은 대략 건A 24% · 건B 43% · 건C 2%(±3%p)예요. 스파이크 수치와 같아야 해요.

- [ ] **Step 6: `worker.py` 문구와 경고**
  - `r["zones"]`에서 `nowb = bool(r["zones"].get("색 정보 없이 나눔"))`을 읽어요. `engine.prepare` 결과의 `zones` 키가 `tone.zones` dict예요.
  - `if not zs:` 오류 문구는 정확히 이걸로 바꿔요: `"사진에서 촬영 정보를 읽지 못해 장면을 나누지 못했어요. 카메라에서 나온 JPG 그대로 올려 주세요."`
  - `nowb`면 기존 `no_wb` 경고 대신 정확히 이 문장 하나를 넣어요: `"이 카메라 JPG에는 색온도 기록이 없어 촬영 시각과 밝기로 장면을 나눴어요. 조명이 다른 사진이 한 장면에 섞일 수 있어요. 그런 사진은 '이 사진만 따로 조정'으로 맞춰 주세요."`
  - `nowb`가 아니면 기존 `no_wb` 경고 그대로예요.

  Run: `.venv/bin/python -I -c "import wsnap.worker"` (`02_prototype`에서)
  Expected: 오류 없이 끝나요.

- [ ] **Step 7: 엔진 쪽 마무리 확인**

  Run: `git -C "/Users/wonjin/Desktop/reSearch/01_한톤 (HANTONE)/02_prototype" status --short`
  Expected:
  - `wsnap/tone.py`, `wsnap/worker.py`, `tests/`만 바뀌었어요.
  - `work/`는 안 보여요.

---

### Task 2: 웹 — 올리기 전 확인과 체험 결과의 경고

**Files:**
- Modify: `03_web/web/src/lib/trial-check.ts`
- Modify: `03_web/web/test/trial-check.test.ts`
- Modify: `03_web/web/src/app/try/page.tsx` (확인 상자 120–140행, 결과 165–185행)
- Modify: `03_web/web/src/lib/api.ts` (`TrialStatus`, 73행)
- Modify: `03_web/server/src/trial.js` (`status`, 110행)
- Modify: `03_web/server/test/api.test.js` (체험 시험, 471–474행)

**Interfaces:**
- Consumes: 엔진 결과 `warnings: string[]` (Task 1)
- Produces:
  - `TrialCheck`에 `coarse: number`가 더해져요.
  - `export function isCoarseMake(make: string | null): boolean`
  - `TrialStatus.warnings?: string[]`

- [ ] **Step 1: 실패하는 시험 쓰기**

  `web/test/trial-check.test.ts`에 더해요:

  ```ts
  test("소니·후지필름은 분석되지만 덜 세밀함을 알려 줌", () => {
    const c = checkTrial([0, 1, 2, 3].map((m, i) => ({ make: i % 2 ? "FUJIFILM" : "SONY", time: at(m) })));
    assert.equal(c.coarse, 4);
    assert.equal(c.unsupported, 0);
    assert.equal(c.paired, 4);
    assert.ok(needsWarning(c));
    assert.ok(isCoarseMake("SONY") && isCoarseMake("FUJIFILM") && !isCoarseMake("Canon") && !isCoarseMake(null));
  });

  test("캐논과 소니를 섞으면 소니만 세고 짝은 함께 셈", () => {
    const c = checkTrial([{ make: "Canon", time: at(0) }, { make: "Canon", time: at(1) }, { make: "SONY", time: at(2) }]);
    assert.equal(c.coarse, 1);
    assert.equal(c.paired, 3);
  });
  ```

  기존 시험의 캐논·니콘만 쓴 경우에 `assert.equal(c.coarse, 0)`을 한 줄씩 더해요.

  `server/test/api.test.js` 471행 `finishJob`에 `warnings: ['색 경고']`를 넣고, 474행 뒤에 다음을 더해요: `assert.deepEqual(r.body.warnings, ['색 경고']);`

  Run: `cd "/Users/wonjin/Desktop/reSearch/01_한톤 (HANTONE)/03_web/web" && npm test` 그리고 `cd ../server && node --test test/`
  Expected:
  - 웹은 `isCoarseMake` import 실패로 FAIL이에요.
  - 서버는 `warnings` undefined로 1개 FAIL이에요.

- [ ] **Step 2: `trial-check.ts` 고치기**
  - `COARSE = ["sony", "fujifilm"]`을 더해요. 주석: 카메라 JPG 메이커노트에 화이트밸런스 배율과 색온도가 없음, 2026-12-08 A7 IV·X-T4 실측.
  - `MAKERS`는 그대로 둬요(분석 가능). 주석에 "파나소닉·올림푸스·OM·라이카는 실제 JPG로 확인 안 함"을 더해요.
  - `checkTrial`이 `coarse`(Make가 COARSE에 드는 장수)를 세요.
  - `needsWarning`은 `... || c.coarse > 0`으로 바꿔요.

- [ ] **Step 3: 서버와 API 형태**
  - `trial.js` `status`의 ready 응답에 `warnings: Array.isArray(result.warnings) ? result.warnings : []`를 더해요.
  - `api.ts` `TrialStatus`에 `warnings?: string[]`를 더해요.

- [ ] **Step 4: `try/page.tsx` 문구**
  - **확인 상자 제목:** `paired < 2 || noExif > 0 || unsupported > 0`이면 지금 제목 "이대로면 맞출 사진 짝이 없을 수 있어요"를 써요. 아니면(소니·후지만 걸림) "올리기 전에 알려 드려요"를 써요.
  - **첫 줄 조건의 셈:** `total - noExif - unsupported`는 그대로예요. 소니·후지도 분석되는 사진이에요.
  - **새 줄**(`coarse > 0`): `소니·후지필름 JPG {fmt.n(coarse)}장 — 색온도 기록이 없어 촬영 시각과 밝기로만 장면을 나눠요. 조명이 다른 사진이 한 장면에 섞일 수 있어요.`
  - **바꿀 줄**(`unsupported`): `아직 분석하지 못하는 기기의 사진 {n}장(휴대폰 등) — 카메라에서 나온 JPG를 골라 주세요.`
  - **결과 화면**(`phase === "ready"`, 두 경우 모두): `status?.warnings?.length`가 있으면 결과 설명 문단 바로 아래에 목록을 보여 줘요. 모양은 `processing/page.tsx` 100행처럼 `<ul className="mt-4 space-y-1 text-sm text-warn-fg">`이고, 항목마다 `<li>`예요.

- [ ] **Step 5: 시험과 검사 통과 확인**

  Run (`03_web/web`에서): `npm test && npx tsc --noEmit -p . && npx eslint src`
  Expected:
  - 시험은 모두 통과해요(trial-check 6개 포함).
  - tsc는 오류 0이에요.
  - eslint는 기존 경고 1개(`react-hooks/incompatible-library`)뿐이에요.

  Run (`03_web/server`에서): `node --test test/`
  Expected: 모두 통과해요.

---

### Task 3: 실제 화면 확인(소니·후지 표본으로 체험)

**Files:** 코드 변경 없어요. 스크립트와 화면 캡처는 `/private/tmp/claude-501/s/058174188852/scratchpad/camtest-scripts/`, `camtest/`에 있어요.

- [ ] **Step 1: 새 엔진 코드로 다시 띄우기**
  - 작업 처리기: 백그라운드 셸 `bz9z0x7ro`를 TaskStop으로 멈춰요. 그다음 같은 명령을 백그라운드로 다시 실행해요(`cd 02_prototype && exec .venv/bin/python -m wsnap.worker run --queue ../03_web/devdata/jobs.sqlite --storage ../03_web/devdata/storage --work-root ../03_web/devdata/work >> ../03_web/devdata/worker.log 2>&1`).
  - 엔진 API와 웹 API: `mcp__Claude_Browser__preview_list` → `preview_stop` → `preview_start {name: "engine-api"}`, `{name: "api-server"}`로 다시 띄워요.

- [ ] **Step 2: 소니 체험**

  Run: `camtest-scripts/trial.mjs`를 `camtest/sony`(A7 IV 3장)로 돌려요(`ego-browser nodejs < trial.mjs`, 대상 폴더만 바꿈).
  Expected:
  - 올리기 전 확인 상자에 소니·후지필름 줄이 보여요.
  - '그대로 올리기' 뒤 단계가 `ready`가 되고 비교 화면이 나와요.
  - 결과 아래에 '색온도 기록이 없어…' 경고가 보여요.
  - 캡처: `camtest/trial-sony-after.png` (Read로 직접 봐요).

- [ ] **Step 3: 후지 체험**

  Step 2와 같게 `camtest/fuji`로 해요 → `camtest/trial-fuji-after.png`.

- [ ] **Step 4: 니콘 체험이 그대로인지와 '다시 시도'**
  - `camtest/nikon`으로 체험해요. 확인 상자가 뜨지 않거나 예전과 같은 이유로만 떠야 해요. 경고가 없고, 장면 수가 이전 시험(10장 → 7장면)과 같아야 해요.
  - 대표님 계정에 예전 소니 실패 결혼식이 있으면 '다시 시도'해서 끝나는지 봐요. 없으면 건너뛰고 보고 때 그렇다고 적어요.

- [ ] **Step 5: 대표님께 보고하고 커밋 여부 묻기**
  - 보고에 넣을 것:
    - 바뀐 파일
    - 시험 결과(엔진 5, 웹, 서버)
    - 회귀 결과(캐논 3건 0장 다름)
    - 캡처 3장
  - 커밋은 대표님이 시킬 때 두 저장소(`02_prototype`, `03_web`)에 각각 해요. 메시지 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`를 붙여요.
