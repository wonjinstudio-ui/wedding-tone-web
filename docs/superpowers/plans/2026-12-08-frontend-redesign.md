# 한톤 화면 전체 개편 + 신랑·신부 셀렉 — 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 모든 화면을 라이트/다크 두 벌의 애플식 무채색 디자인으로 바꾸고(작업 화면은 라이트룸식 틀), 용어를 확정한 쉬운 말로 통일하고, 신랑·신부 셀렉(장수 제한·다 골랐어요·라이트룸 넘기기)과 사용 설명서(`/guide`)를 더한다.

**Architecture:** 토큰 한 벌을 `[data-theme]`로 바꾸고(next-themes), 공통 부품과 작업 화면 틀(`WorkShell` + `WorkLayout`)을 먼저 만든 뒤 화면을 하나씩 옮긴다. 셀렉은 `weddings`에 열 두 개와 API 몇 개를 더하는 작은 서버 변경. 순수 함수(대비 계산, 단계 문구, 라이트룸 복사 형식, 옛 말 검사)는 `web/test/*.test.ts`에서 Node 내장 테스트로 확인.

**Tech Stack:** Next.js 16 · React 19 · Tailwind v4 · shadcn(Base UI) · next-themes(이미 설치됨) · TanStack Query · Zustand · Node 22+ 서버(`node:sqlite`, `node:test`).

**Spec:** `docs/superpowers/specs/2026-12-08-frontend-redesign-design.md` (2026-12-08 승인). 시안: `../.superpowers/brainstorm/2483-1796708725/content/screens-v4.html`, `guide.html` (저장소 밖 — 브라우저로 열어 보며 맞출 것).

## Global Constraints

- 모든 회색은 `oklch(L 0 0)`(채도 0). `zinc`·`slate`·`stone`·애플 회색(#f5f5f7 등) 금지.
- 사진 위에 색 면·그라데이션 금지. 상태 표시는 사진 왼쪽 위 작은 글자 배지와 바깥 2px 테두리만.
- 서체는 Pretendard Variable 하나. `Gowun_Batang`·`font-display` 완전히 제거.
- 대비: 본문·보조·힌트 글자 4.5:1 이상(패널·바탕 위), 입력칸 테두리 3:1 이상 — `web/scripts`가 아니라 `web/test/contrast.test.ts`가 판정.
- 화면에 보이는 말은 설계 4절 표만: 장면 · 기준 사진 · 직접 맞추기 · 직접 맞춘 사진 · 나머지 사진에 적용 · 제외/제외됨/다시 넣기 · 흔들린 것 같은 사진 · 사진 분석 · 지난 보정값 불러오기 · 다운로드 · 비밀번호 4자리 · 신랑·신부가 고른 사진. 단계 이름: **업로드 · 기준 사진 · 직접 맞추기 · 전체 확인 · 필터 · 다운로드.** 코드 이름(변수·주소·DB 열)은 바꾸지 않음.
- `COPY`(`web/src/lib/api.ts`)의 고정 문구는 `share`만 바꿈: "신랑·신부는 링크와 비밀번호 4자리로 로그인 없이 사진을 보고 받을 수 있어요. 고른 사진과 메모는 이 화면에 모여요."
- 가격·무료 1건·월 무제한 규칙, 키보드 동작(`DESIGN.md` 9절), 미리보기 요청 큐, 업로드 이어 올리기, 직접 맞춘 사진 보존은 그대로(설계 7절).
- 고객 사진은 어디에도 쓰지 않음. 브랜드 사진은 `web/public/brand/`의 파일만(외부 사진 주소를 코드에 넣지 않음). 파일이 없으면 같은 크기의 무채색 칸.
- `devdata/`(시험 계정·사진) 안을 열거나 저장소에 넣지 않음.
- **커밋·푸시는 대표님이 말할 때만.** 각 작업의 마지막 단계는 커밋 대신 "확인"(린트·빌드·테스트 + 스크린숏).
- 작업 화면 한 개를 옮길 때마다 라이트/다크 스크린숏을 대표님께 보여 드리고 다음으로(설계 10절).

## Review Focus

1. **한글 입력 상태에서 단축키**: 새 `WorkShell`·`WorkLayout`에서 `[`·`]`·`?`·`Space`가 한글 IME 상태로도 동작해야 함 → Task 4 확인 단계에 수동 점검 포함.
2. **테마 깜빡임/불일치**: 첫 로드에서 라이트↔다크가 번쩍 바뀌거나 서버·클라이언트 HTML 불일치 경고 → Task 1에서 `suppressHydrationWarning` + 토글은 마운트 뒤에만 그림, 콘솔 경고 없음 확인.
3. **이미 만든 링크(장수 없음)**: `share_limit`이 NULL인 링크는 제한 없이 지금처럼 동작해야 함 → Task 11 테스트 `limit 없는 옛 링크는 제한 없음`.
4. **다운로드 파일을 다시 만든 뒤 셀렉**: 갤러리에서 빠진 사진의 하트는 장수·목록에서 빠지고 기록은 남아야 함 → Task 11 테스트 `갤러리에서 빠진 사진의 하트는 세지 않음`.
5. **라이트 모드 사진 판단**: 라이트 모드에서도 사진 뒤 바탕이 무채색이고 기본 캔버스가 oklch(92% 0 0) → Task 1 대비 테스트에 캔버스 채도 0 확인 포함, Task 5 스크린숏.

---

## 파일 지도

| 파일 | 할 일 |
|---|---|
| `web/src/app/globals.css` | 토큰 한 벌(라이트/다크), 캔버스, 장면 색 |
| `web/src/app/layout.tsx` | 고운바탕 제거, `suppressHydrationWarning` |
| `web/src/components/app/theme.tsx` (새) | `ThemeProvider`, `ThemeToggle` |
| `web/src/components/app/providers.tsx` | 테마 공급, Toaster 테마 |
| `web/src/components/app/bits.tsx` | `Logo`, `StageLine`, `PhotoBadge`, `Segmented`, `BrandImg` |
| `web/src/components/app/outer-shell.tsx` (새) | 바깥 화면 위 내비 + 본문 폭 |
| `web/src/components/app/work-shell.tsx` | 위 막대(단계 세그먼트) + `WorkLayout` |
| `web/src/components/app/histogram.tsx` (새) | 보이는 사진으로 히스토그램 |
| `web/src/lib/stage.ts` (새, 순수) | 목록 줄 단계 문구 |
| `web/src/lib/select-copy.ts` (새, 순수) | 라이트룸 복사 문구 |
| `web/src/lib/api.ts` | 타입·API 추가, `COPY.share` |
| `web/src/lib/hooks.ts` | 캔버스 `auto` |
| `web/src/app/**/page.tsx` | 화면 옮기기 |
| `web/src/app/guide/page.tsx` (새) | 사용 설명서 |
| `web/test/*.test.ts` (새) + `web/package.json` | `"test": "node --experimental-strip-types --test test/*.test.ts"` |
| `server/src/db.js`, `share.js`, `weddings.js` | 셀렉 열·API, EXIF |
| `server/src/exif.js` (새) | JPG EXIF 몇 값 읽기 |
| `server/test/api.test.js` | 셀렉·EXIF 테스트 |
| `DESIGN.md` | 설계 8절대로 고침 |

---

### Task 1: 토큰 한 벌 + 라이트/다크 전환

**Files:**
- Modify: `web/src/app/globals.css`, `web/src/app/layout.tsx`, `web/src/components/app/providers.tsx`, `web/src/lib/hooks.ts`, `web/package.json`
- Create: `web/src/components/app/theme.tsx`, `web/test/contrast.test.ts`
- Modify (클래스 지우기만): `theme-work`/`theme-light`를 쓰는 9곳(`grep -rn "theme-work\|theme-light" web/src`)

**Interfaces:**
- Produces: CSS 변수 `--page --bg --panel --raised --hover --popover --line --line-strong --text --text-2 --text-3 --brand --brand-ink --brand-fg --danger --danger-fg --success-fg --warn-fg --canvas --z1…--z6`; Tailwind 색 `bg-page` 추가(`--color-page`), 나머지 이름은 지금과 같음.
- Produces: `ThemeProvider({children})`, `ThemeToggle({className?: string})` in `theme.tsx`; `usePrefs().canvas: "auto" | "dark" | "mid" | "light"`(기본 `"auto"`).
- Produces: `@custom-variant dark (&:is([data-theme="dark"] *));`

- [ ] **Step 1: 대비 테스트 쓰기** — `web/test/contrast.test.ts`: `globals.css`를 읽어 `[data-theme="light"]`(및 `:root`)·`[data-theme="dark"]` 블록에서 `--name: oklch(L% 0 0)`를 뽑고, 무채색 휘도 `Y = (L/100)^3`, 대비 `(Y1+0.05)/(Y2+0.05)`로 판정.
```ts
test("두 테마 모두 글자 4.5:1, 입력칸 테두리 3:1", () => {
  for (const t of ["light", "dark"]) {
    for (const fg of ["--text", "--text-2", "--text-3"]) for (const bg of ["--panel", "--bg", "--page"]) assert.ok(ratio(t, fg, bg) >= 4.5, `${t} ${fg}/${bg}`);
    assert.ok(ratio(t, "--line-strong", "--panel") >= 3, `${t} line-strong`);
  }
});
test("회색 토큰은 모두 채도 0", () => { /* 두 블록의 oklch(...) 중 장면 색(--z1~--z6)·의미 색(--danger*, --success-fg, --warn-fg)을 뺀 나머지는 두 번째 값이 0 */ });
test("캔버스 기본값: 다크 27%, 라이트 92%", () => { assert.equal(L("dark", "--canvas"), 27); assert.equal(L("light", "--canvas"), 92); });
```
- [ ] **Step 2: `web/package.json`에 `"test"` 스크립트 추가 후 실행** — Run: `cd web && npm test` → Expected: FAIL(블록이 아직 `.theme-work`).
- [ ] **Step 3: `globals.css` 다시 쓰기** — `:root, [data-theme="light"] {…}` / `[data-theme="dark"] {…; color-scheme: dark}`. 시작 값은 설계 3-1 표, **단 표의 값 중 다크 `--text-3`(55%)과 두 테마 `--line-strong`은 대비를 못 넘으니** 다크 `--text-3` ≥ 62%, 다크 `--line-strong` ≥ 50%, 라이트 `--line-strong` ≤ 64%로. `--page`(다크 0%, 라이트 100%) 추가. 캔버스: 기본은 테마 값, `[data-canvas="dark"] {--canvas: oklch(27% 0 0)} [data-canvas="mid"] {56.5%} [data-canvas="light"] {92%}`. 장면 색 `--z1~--z6`: 다크는 지금 6색(DESIGN 4-3), 라이트는 같은 색상각에서 L을 낮춘 값. `--font-display`는 `var(--font-sans)`로(이후 작업에서 쓰임 제거). `--accent-soft`→`var(--raised)`, `--accent-deep`→`var(--text)`로 임시 별칭(Task 14에서 제거). `--shadow-soft`는 라이트만 값, 다크는 `0 0 0 1px var(--line)`.
- [ ] **Step 4: 테스트 통과 확인** — Run: `cd web && npm test` → PASS.
- [ ] **Step 5: `theme.tsx` 만들기** — next-themes `ThemeProvider attribute="data-theme" defaultTheme="system" enableSystem storageKey="ht-theme" disableTransitionOnChange`. `ThemeToggle`: 마운트 전에는 같은 크기 빈 버튼, 뒤에는 `resolvedTheme`에 따라 해/달 아이콘(lucide `Sun`/`Moon`), `aria-label` "라이트 모드로 바꾸기"/"다크 모드로 바꾸기".
- [ ] **Step 6: `layout.tsx`·`providers.tsx`** — `Gowun_Batang` import와 변수 제거, `<html … suppressHydrationWarning>`. Providers는 `ThemeProvider`로 감싸고 Toaster는 `theme={resolvedTheme}`(감싸던 `theme-*` div 제거).
- [ ] **Step 7: `theme-work`/`theme-light` 클래스 9곳 지우기, `usePrefs` 캔버스 기본 `"auto"`** — `WorkShell` 루트는 `data-canvas={canvas === "auto" ? undefined : canvas}`. zustand persist `version: 2`, 옛 값 `"dark"`는 그대로 둠(작가가 고른 값).
- [ ] **Step 8: 확인** — Run: `cd web && npm test && npm run lint && npm run build` → 모두 통과. 개발 서버에서 `/`, `/w/<id>/review`를 라이트·다크로 열어 콘솔에 hydration 경고 없음, 새로 고침 때 깜빡임 없음.

---

### Task 2: 공통 부품

**Files:**
- Modify: `web/src/components/app/bits.tsx`
- Create: `web/src/components/app/outer-shell.tsx`, `web/src/lib/stage.ts`, `web/test/stage.test.ts`

**Interfaces:**
- Consumes: Task 1 토큰, `ThemeToggle`.
- Produces:
  - `Logo({className?})` — 두 반지 `LogoMark` + "한톤"(Pretendard 700, 16px).
  - `stageLine(w: {stage: Stage; job?: {progress?: number}; share_submitted_at?: string | null; share_picked?: number}) => {text: string; tone: "good" | "busy" | "warn" | "bad" | "idle"; progress?: number}` in `lib/stage.ts`(import 없는 순수 함수, `Stage` 타입은 문자열 유니언으로 직접 선언).
  - `StageLine({w})` — 색 점 + 글자 + (progress 있으면) 진행 막대.
  - `PhotoBadge({kind: "ref" | "fixed" | "shaky" | "excluded"})` — 글자 `기준`/`맞춤`/`흔들림?`/`제외됨`, 10~11px 굵게, 반투명 검정 바탕(라이트에선 흰 바탕), `흔들림?`만 `text-warn-fg`.
  - `Segmented<T extends string>({value: T; options: {value: T; label: React.ReactNode}[]; onChange(v: T): void; ariaLabel: string})` — 둥근 세그먼트(`role="radiogroup"`).
  - `BrandImg({name: string; alt: string; className?})` — `/brand/${name}`를 그리고, 못 불러오면 같은 칸을 `bg-raised`로.
  - `OuterShell({children, active?: "weddings" | "guide", width?: "narrow" | "wide", themeToggle?: boolean})` — 위 내비 60px(로고 · 결혼식 · 사용 설명서 · 오른쪽: 계정 메뉴, 그 안에 테마 바꾸기), 본문 `max-w-[1040px]`(wide는 1200px). `themeToggle={false}`면 테마 바꾸기를 숨김(체험 `/try`는 운영체제 설정만 따름 — 설계 3-1).
- 지우기: `StageText`(쓰는 곳은 이 작업에서 `StageLine`으로 바꿈).

- [ ] **Step 1: `web/test/stage.test.ts` 쓰기**
```ts
assert.deepEqual(stageLine({ stage: "exported" }), { text: "다운로드할 수 있어요", tone: "good" });
assert.deepEqual(stageLine({ stage: "analyzing", job: { progress: 0.62 } }), { text: "사진 분석하는 중 · 62%", tone: "busy", progress: 0.62 });
assert.equal(stageLine({ stage: "editing" }).text, "보정할 차례");
assert.equal(stageLine({ stage: "learning" }).text, "나머지 사진에 적용하는 중");
assert.equal(stageLine({ stage: "exporting", job: { progress: 0.3 } }).text, "다운로드 파일 만드는 중 · 30%");
assert.equal(stageLine({ stage: "analyze_failed" }).tone, "bad");
assert.deepEqual(stageLine({ stage: "exported", share_submitted_at: "2026-12-10T01:00:00Z", share_picked: 30 }), { text: "신랑·신부 셀렉 완료 · 30장", tone: "good" });
```
- [ ] **Step 2: 실행해 실패 확인** — `cd web && npm test` → FAIL(모듈 없음).
- [ ] **Step 3: `lib/stage.ts` 구현, 테스트 통과** — uploading "올리기 전"(idle), deleting "지우는 중"(idle).
- [ ] **Step 4: `bits.tsx`·`outer-shell.tsx` 부품 만들기**(위 Interfaces 그대로). 계정 메뉴는 지금 목록 화면의 계정·로그아웃 동작을 옮겨 옴.
- [ ] **Step 5: 확인** — `npm test && npm run lint && npm run build` 통과.

---

### Task 3: EXIF 읽기 API (서버)

**Files:**
- Create: `server/src/exif.js`
- Modify: `server/src/weddings.js`(라우트 1개), `server/test/api.test.js`, `web/src/lib/api.ts`

**Interfaces:**
- Produces: `readExif(buf: Buffer) => {iso?: number; focal?: number; fnumber?: number; shutter?: string} | null` (`exif.js`, 의존성 없이 APP1/TIFF IFD0→ExifIFD에서 태그 0x8827 ISO, 0x920A 초점거리, 0x829D 조리개, 0x829A 노출시간만; 노출시간은 `1/160` 또는 `2s` 문자열).
- Produces: `GET /api/weddings/:id/exif/:name` → 200 `{iso, focal, fnumber, shutter}`(없는 값은 빠짐) / 404(로컬 저장소가 아니거나 파일 없음). `NAME` 검사로 경로 이탈 막음.
- Produces (web): `api.exif(id: string, name: string): Promise<Exif>`, `type Exif = {iso?: number; focal?: number; fnumber?: number; shutter?: string}`.

- [ ] **Step 1: 테스트 쓰기** — `server/test/api.test.js`에 `test('촬영 정보(EXIF): 올린 JPG에서 ISO·초점거리·조리개·셔터')`: 테스트 안에서 최소 EXIF가 든 JPG 버퍼를 만들어(`FFD8` + APP1 `Exif\0\0` + 리틀 엔디언 TIFF, IFD0에 0x8769 → ExifIFD에 ISO 1600, 초점 35/1, 조리개 2/1, 노출 1/160) 업로드한 뒤 `GET …/exif/IMG_1.jpg` → `{iso: 1600, focal: 35, fnumber: 2, shutter: "1/160"}`. EXIF 없는 JPG → `{}`. `../x.jpg` → 404. 남의 결혼식 → 404.
- [ ] **Step 2: 실패 확인** — `cd server && npm test` → 새 테스트 FAIL.
- [ ] **Step 3: `exif.js`와 라우트 구현.**
- [ ] **Step 4: 통과 확인** — `cd server && npm test` → 전부 PASS.

---

### Task 4: 작업 화면 틀 (WorkShell + WorkLayout)

**Files:**
- Modify: `web/src/components/app/work-shell.tsx`
- Create: `web/src/components/app/histogram.tsx`

**Interfaces:**
- Consumes: `Logo`, `Segmented`, `ThemeToggle`, `Kbd`, `usePrefs`, `useWedding`.
- Produces:
  - `STEPS`: `[{key:"upload", label:"업로드", match:["upload","processing"]}, {key:"reference", label:"기준 사진"}, {key:"fixes", label:"직접 맞추기"}, {key:"review", label:"전체 확인", match:["review","select"]}, {key:"filter", label:"필터"}, {key:"download", label:"다운로드"}]`. 다운로드 칸은 `/w/[id]/download`로 가는 링크.
  - 위 막대 52px: 왼쪽 `Logo`(목록 링크) · 결혼식 이름 · 장수 / 가운데 단계 세그먼트(지난 단계 초록 체크, 다음 단계 번호, 직접 맞추기 칸에 `fix_done/fix_total`, 업로드 칸은 분석 중이면 "분석 62%") / 오른쪽 `단축키 ?` · 사진 뒤 바탕(자동·어두운·중간·밝은) · `ThemeToggle` · `next` 슬롯.
  - `WorkShell({children, next?: React.ReactNode})` — `next`는 각 화면이 넘기는 주 버튼("다음: 필터 고르기 →" 등).
  - `WorkLayout({left?, toolbar?, center, right?, strip?, status?})` — 상태 줄 오른쪽 끝에는 늘 "{12월 22일}에 사진이 자동으로 지워져요"(`wedding.delete_at`, `toLocaleDateString("ko-KR", {month:"long", day:"numeric"})`). 설계 3-3 그림대로: 왼쪽 264px, 오른쪽 300px, 가운데 도구줄 44px, 아래 장면 색 띠 4px + 필름스트립, 상태 줄 30px. `[`/`]`로 왼쪽/오른쪽 접기(지금 동작 옮김). 가운데 배경은 `bg-canvas`.
  - `Histogram({src: string | null})` — 보이는 그림을 256px 캔버스로 줄여 R·G·B·밝기 네 겹 그림(SVG), `src`가 바뀌면 다시 계산, 계산 실패(CORS 등) 시 빈 칸.
  - `SHORTCUTS` 묶음 이름과 설명을 새 말로: "흔들린 것 같은 사진 보기 (전체 확인에서)", "기준 사진", "직접 맞추기", "W: 흰색 찍기(누른 곳을 흰색으로)", "X: 제외 / 다시 넣기", "O: 누르고 있으면 원본 켜고 끄기" 등.
  - `NotReady`·`DesktopOnly` 문구: "사진을 다 올리고 분석을 시작하면 열려요.", "사진을 분석하는 중이에요. 끝나면 열려요.", "사진 분석에 실패했어요. 분석 화면에서 다시 시도해 주세요.", 버튼 "분석 화면으로 →".
- [ ] **Step 1: 틀 구현.**
- [ ] **Step 2: 확인** — `npm run lint && npm run build`. 개발 서버에서 `/w/<id>/review`를 열어(내용은 아직 옛 화면) 위 막대 단계 이동·`?` 표·`[` `]`·바탕 바꾸기·테마 바꾸기를 **영문 입력과 한글 입력 상태 둘 다**에서 확인. 라이트/다크 스크린숏.

---

### Task 5: 기준 사진 화면

**Files:** Modify `web/src/app/w/[id]/(work)/reference/page.tsx` (+ `slider-row.tsx`, `photo-stage.tsx` 모양만)

**Interfaces:** Consumes `WorkShell`(`next`= "다음: 직접 맞추기 →"), `WorkLayout`, `Histogram`, `api.exif`.

- [ ] **Step 1: 배치 옮기기** — 왼쪽: 미리보기 + 장면 목록(색 점·이름·빛 설명·장수·완료 ✓) + "기준 사진이란?" 설명 + "다른 사진을 기준으로 바꾸기". 가운데: 한 장 / 전후 비교 세그먼트, 사진. 오른쪽: 히스토그램 + 촬영 정보 한 줄(값 없으면 숨김) + 슬라이더 묶음 "빛"(노출·대비·하이라이트·섀도) "색"(색온도·틴트·채도) "마무리"(샤프닝·비네팅) + 흰색 찍기 · 지난 보정값 불러오기 + 주 버튼 "저장하고 다음 장면 →". 아래: 같은 장면 미리보기 필름스트립.
- [ ] **Step 2: 문구** — 화면 안 모든 '구역/기준 컷/스타일 값/스포이트' 문장을 4절 말로(예: "장면마다 기준 사진 한 장을 보정해요", "이 값이 같은 장면 사진의 출발점이 돼요", 흰색 찍기 안내와 오류 문장도).
- [ ] **Step 3: 확인** — lint·build, 키보드(↑↓←→, Shift, W, Space, Z) 동작, 라이트/다크 스크린숏을 대표님께.

### Task 6: 직접 맞추기 화면
**Files:** Modify `web/src/app/w/[id]/(work)/fixes/page.tsx`
- [ ] **Step 1: 배치** — 가운데 기준 사진 | 지금 사진 나란히, 오른쪽 값 3개(밝기·색온도·틴트) + "12 / 40", 아래 40장 필름스트립(직접 맞춘 사진에 `PhotoBadge kind="fixed"`). `next` = "나머지 사진에 적용 →".
- [ ] **Step 2: 문구** — "기준 사진과 같은 톤·밝기로 보이게 맞춰 주세요. 그대로 좋으면 Enter.", "직접 맞추기를 마쳤어요", "나머지 사진에 적용하는 중…", "이 사진을 제외했어요 · 다시 넣기", "흔들렸거나 못 쓰는 사진이면 제외(X)".
- [ ] **Step 3: 확인** — lint·build, 키보드 전부(Enter 두 번 저장 방지 그대로), 스크린숏을 대표님께.

### Task 7: 전체 확인 + 흔들린 것 같은 사진
**Files:** Modify `web/src/app/w/[id]/(work)/review/page.tsx`, `select/page.tsx`
- [ ] **Step 1: 배치** — 시안 `screens-v4.html` 작업 화면 그대로: 왼쪽 미리보기·장면 목록·"골라 보기"(전체 / 흔들린 것 같은 사진 / 직접 맞춘 사진 / 제외한 사진, 개수). '흔들린 것 같은 사진'을 누르면 `/w/[id]/select`로. 가운데 장면별 격자(장면 제목 고정, `PhotoBadge`), 도구줄(격자·한 장·전후 비교, "누르고 있으면 원본 Space", 썸네일 크기). 오른쪽 히스토그램·이 사진(파일·장면·자동으로 맞춘 밝기·자동으로 맞춘 색온도·상태) + "이 사진만 따로 조정"(밝기·색온도·틴트) + 안내 "여기서 바꾼 사진은 나중에 전체 적용을 다시 해도 그대로 남아요." `next` = "다음: 필터 고르기 →".
- [ ] **Step 2: select 화면** — 같은 틀 안 보기로, 문구 "흔들린 것 같은 사진을 모았어요. 틀릴 때가 많으니 직접 보고 골라 주세요. 제외한 사진은 다운로드에서 빠지고, 언제든 다시 넣을 수 있어요." 버튼 제외(X)/남기기(Enter).
- [ ] **Step 3: 확인** — lint·build, 키보드(화살표·X·O·Space), 가상 스크롤 유지, 스크린숏을 대표님께.

### Task 8: 필터 화면
**Files:** Modify `web/src/app/w/[id]/(work)/filter/page.tsx`
- [ ] **Step 1: 배치·문구** — 왼쪽 필터 목록, 가운데 크게, 오른쪽 세기 + 세부 값. `next` = "이 필터로 다운로드 →". 문구는 지금 뜻 그대로 4절 말로.
- [ ] **Step 2: 확인** — lint·build, ↑↓ 고르기·Z, 스크린숏을 대표님께.

### Task 9: 업로드 · 사진 분석 화면
**Files:** Modify `web/src/app/w/[id]/(work)/upload/page.tsx`, `processing/page.tsx`
- [ ] **Step 1: 배치** — `WorkShell` 위 막대만, 가운데 넓게(패널·필름스트립 없음). 업로드 끌어다 놓는 곳 아래 한 줄 고정: "카메라가 붙인 이름 그대로 올려 주세요. 원본과 이름이 같아야 신랑·신부가 고른 사진의 원본을 바로 찾을 수 있어요." + "자세히 →"(`/guide#names`).
- [ ] **Step 2: 문구** — '처리'→'사진 분석' 전부: 버튼 "분석 시작"·"N장으로 분석 시작", "분석을 시작하면 사진을 더 올릴 수 없어요", 단계 이름 "사진 받기 · 사진 밝기 재기 · 장면 나누기 · 얼굴과 흔들림 살펴보기 · 미리보기 만들기", 끝 "분석이 끝났어요 — 기준 사진 보정을 시작할 수 있어요", 탭 제목 "(62%) 분석 중 · 한톤", 브라우저 알림 "사진 분석이 끝났어요".
- [ ] **Step 3: 확인** — lint·build, 이어 올리기·같은 이름 안내·탭 닫기 경고 그대로, 스크린숏을 대표님께.

---

### Task 10: 바깥 화면 — 목록 · 로그인 · 계정 · 체험 · 약관

**Files:** Modify `web/src/app/page.tsx`, `login/form.tsx`, `login/page.tsx`, `account/page.tsx`, `try/page.tsx`, `components/app/legal-doc.tsx`

**Interfaces:** Consumes `OuterShell`, `StageLine`, `BrandImg`, `stageLine`.

- [ ] **Step 1: 결혼식 목록** — 시안 '결혼식 목록' 그대로: 큰 제목 "결혼식"(40px/700) + "이어서 보정하거나, 끝난 결혼식을 다운로드하세요." + "+ 새 결혼식". 무료 안내 띠(남은 무료 1건이 있을 때만, 고정 문구 `COPY.trial` + `COPY.noPay`). 카드 안 줄: 사진 3장 칸(지금은 `bg-raised` 빈 칸 — 결혼식 사진 썸네일 API가 없으므로 이번에는 빈 칸, *설계 9절이 맡긴 부분*), 이름, 장수, `StageLine`, "N일 뒤 지워져요", 할 일 버튼 1개(exported: "다운로드", editing/learning: "이어서 하기", analyzing/exporting: "진행 보기", uploading: "이어서 올리기"). 빈 화면: "첫 결혼식을 만들어 볼까요?" + 버튼. 새 결혼식 대화상자 제목에서 `font-display` 제거.
- [ ] **Step 2: 로그인** — 왼쪽 큰 제목 "결혼식 사진 천 장,\n같은 톤 같은 밝기로." + "장면마다 한 장만 보정하면 나머지 사진이 그 색을 따라가요." + 3단계 + `BrandImg` 전후 두 장(`login-before.jpg`/`login-after.jpg`, 가운데 선 기준 반씩, 라벨 "찍은 그대로"/"한톤으로 맞춘 뒤"). 오른쪽 "시작하기": 카카오 → Google → 이메일(DESIGN 12절 순서 유지), 동의, 주 버튼, "가입 없이 먼저 해 보기" 상자. `?mode=signup` 동작 그대로.
- [ ] **Step 3: 계정·체험·약관** — `OuterShell` 안으로(체험은 `themeToggle={false}`, 로그인 안 한 상태라 계정 메뉴 없음), 문구 4절. 체험: "조명 구역" → "장면", "기준 컷" → "기준 사진", "톤 맞춤" 라벨 유지.
- [ ] **Step 4: 확인** — lint·build, 휴대폰 폭(375px)에서 목록·로그인, 라이트/다크 스크린숏을 대표님께.

### Task 11: 셀렉 — 서버

**Files:** Modify `server/src/db.js`, `server/src/share.js`, `server/src/weddings.js`, `server/test/api.test.js`

**Interfaces:**
- DB: `weddings.share_limit INTEGER`, `weddings.share_submitted_at TEXT` (기존 `ALTER TABLE` 마이그레이션 방식). `forget()`에서 둘 다 NULL로.
- 작가:
  - `POST /api/weddings/:id/share` 본문 `{limit?: number}` — 새 링크는 `limit` 없으면 30. 이미 있던 링크를 새로 만들 때는 `limit`·`share_submitted_at` 유지(본문 `limit`이 오면 그 값).
  - `PATCH /api/weddings/:id/share` `{limit: number}` — 1~500 정수, 링크 사진 수 이하, 지금 하트 수 이상. 제출 뒤에는 409 "셀렉이 끝난 뒤에는 바꿀 수 없어요. 셀렉 다시 열기를 먼저 눌러 주세요". 넘으면 400 "링크에 있는 사진은 N장이에요" / 409 "이미 N장을 골랐어요".
  - `POST /api/weddings/:id/share/reopen` → `share_submitted_at = NULL`.
  - `GET …/share` 응답에 `limit: number | null`, `submitted_at: string | null`, `picked: number` 추가. `picks`는 **지금 갤러리에 있는 이름만**.
  - `GET /api/weddings` 각 결혼식에 `share_submitted_at`, `share_picked`(갤러리에 있는 하트 수, 제출된 경우만 계산해도 됨).
- 신랑·신부:
  - `GET /api/g/:token`에 `limit`, `picked`, `submitted_at` 추가.
  - `PUT /api/g/:token/picks/:name` — 제출 뒤 409 "작가님께 이미 보냈어요. 바꾸려면 작가님께 말씀해 주세요"; `picked: true`로 하트 수가 `limit`을 넘으면 409 "{limit}장까지 고를 수 있어요. 다른 사진의 하트를 빼고 골라 주세요". 메모만 바꾸는 요청은 장수 검사 안 함. `limit` NULL이면 제한 없음.
  - `POST /api/g/:token/submit` — 하트 0장이면 400 "먼저 마음에 드는 사진에 하트를 눌러 주세요", 이미 제출이면 200 그대로, 아니면 `share_submitted_at = now()`.
- 하트 수 세기: `share_picks.picked=1` 이고 이름이 `galleryExport().names`에 있는 것만(헬퍼 `pickedCount(ctx, wid, names): number`).

- [ ] **Step 1: 테스트 쓰기** — `server/test/api.test.js`에 새 `test('셀렉: 장수 제한 → 다 골랐어요 → 잠김 → 다시 열기')`(기존 링크 테스트처럼 갤러리 `IMG_1~IMG_3` 준비):
  - 링크 만들기 `{limit: 2}` → `GET share`의 `limit === 2`.
  - 하트 IMG_1, IMG_2 → 200; IMG_3 하트 → 409; IMG_3 메모만 → 200.
  - `PATCH share {limit: 1}` → 409(이미 2장), `{limit: 4}` → 400(사진 3장), `{limit: 3}` → 200.
  - 하트 0장인 다른 결혼식 `submit` → 400.
  - `submit` → 200, `GET /api/g`의 `submitted_at` 있음, 하트 바꾸기 → 409, `PATCH limit` → 409.
  - `GET /api/weddings`의 그 결혼식 `share_submitted_at` 있음, `share_picked === 2`.
  - 새 링크 만들기 → `limit === 3`, `submitted_at` 그대로.
  - `reopen` → 하트 바꾸기 200.
- [ ] **Step 2: Review Focus 테스트 둘 추가**
  - `limit 없는 옛 링크는 제한 없음`: DB에서 `share_limit = NULL`로 바꾼 링크에 하트 3장 → 모두 200.
  - `갤러리에서 빠진 사진의 하트는 세지 않음`: IMG_3에 하트 → 새 내보내기 결과 `names: ['IMG_1','IMG_2']`로 끝냄 → `GET share`의 `picked`·`picks`에 IMG_3 없음, DB `share_picks`에는 남아 있음.
- [ ] **Step 3: 실패 확인** — `cd server && npm test` → 새 테스트 FAIL.
- [ ] **Step 4: 구현.**
- [ ] **Step 5: 통과 확인** — `cd server && npm test` → 전부 PASS(기존 13개 포함).

### Task 12: 셀렉 — 다운로드 화면 · 신랑·신부 화면 · 목록 줄

**Files:**
- Modify: `web/src/app/w/[id]/download/page.tsx`, `web/src/app/g/[token]/page.tsx`, `web/src/lib/api.ts`, `web/src/app/page.tsx`
- Create: `web/src/lib/select-copy.ts`, `web/test/select-copy.test.ts`

**Interfaces:**
- Consumes: Task 11 API.
- Produces (`api.ts`): `ShareInfo` += `limit: number | null; submitted_at: string | null; picked: number`; `Gallery` += 같은 세 값; `Wedding` += `share_submitted_at?: string | null; share_picked?: number`; `api.createShare(id, limit?: number)`, `api.setShareLimit(id, limit)`, `api.reopenShare(id)`, `api.gallerySubmit(token)`; `COPY.share` 새 문장.
- Produces (`select-copy.ts`, 순수): `lightroomNames(picks: {name: string; picked: boolean}[]): string` — 하트만, 확장자(마지막 `.` 뒤) 뗀 이름을 이름순으로 공백 하나로 이음. `notesList(picks: {name: string; picked: boolean; note: string}[]): string` — 하트 또는 메모가 있는 사진을 이름순으로 한 줄에 하나 `IMG_6978 — 메모`(메모 없으면 이름만), 줄바꿈 `\n`.

- [ ] **Step 1: `web/test/select-copy.test.ts`**
```ts
const P = [{ name: "IMG_7012.JPG", picked: true, note: "" }, { name: "IMG_6978.jpg", picked: true, note: "얼굴을 조금 밝게" },
           { name: "A_0001.JPG", picked: false, note: "배경 어두워요" }, { name: "IMG_9.v2.jpg", picked: true, note: "" }];
assert.equal(lightroomNames(P), "IMG_6978 IMG_7012 IMG_9.v2");
assert.equal(notesList(P), "A_0001 — 배경 어두워요\nIMG_6978 — 얼굴을 조금 밝게\nIMG_7012\nIMG_9.v2");
assert.equal(lightroomNames([]), "");
```
- [ ] **Step 2: 실패 확인 → `select-copy.ts` 구현 → 통과 확인** (`cd web && npm test`).
- [ ] **Step 3: 다운로드 화면** — 시안 '다운로드·보내기' 그대로: 왼쪽 보정 전후 분할 비교 + 썸네일, 오른쪽 카드(사진 수 "(제외한 N장 빼고)", 필터, 파일 사양, 파일 이름, 결제 방식 두 개, 주 버튼 "결제하고 다운로드", `COPY.noPay`). 아래 카드 "신랑·신부에게 보내기": 링크 만들기 전에는 "고를 장수" 숫자 칸(기본 30) + "링크 만들기"; 만든 뒤 링크·비밀번호 4자리·"보낼 문장 복사"·"링크만 복사"·"새 링크로 바꾸기"·"링크 끄기", 고를 장수 바꾸기(제출 전만). 오른쪽 "신랑·신부가 고른 사진 · 하트 N장 · 메모 M개": 제출 전 "고르는 중 · 12 / 30장", 제출 뒤 "셀렉 완료 · 12월 10일" + "셀렉 다시 열기"(확인 대화상자) + 버튼 "라이트룸 검색용 이름 복사"(`lightroomNames`)·"메모 포함 목록 복사"(`notesList`) + 도움말 한 줄 "원본과 파일 이름이 같으면 라이트룸 라이브러리 텍스트 필터(파일 이름 · 포함)에 붙여 넣어 바로 찾을 수 있어요. 자세히 →"(`/guide#lr`) + "{날짜}에 지워져요 — 그 전에 목록을 복사해 두세요." 브라우저 알림: 30초 새로 고침에서 `submitted_at`이 처음 생기면 "신랑·신부가 셀렉을 마쳤어요"(알림 허락한 경우만).
- [ ] **Step 4: 신랑·신부 화면** — 시안 그대로 휴대폰 먼저: 제목·작가·장수·보관 날짜, "전체 받기", "♥ 하트만 보기 N", 위에 고정 "12 / 30장 골랐어요"(limit NULL이면 "12장 골랐어요"), 하트 1장 이상이면 "다 골랐어요" 버튼 → 확인 대화상자("30장을 작가님께 보낼까요? 보낸 뒤에는 바꿀 수 없어요." / 덜 골랐으면 "30장 중 24장을 골랐어요. 이대로 보낼까요?"). 제출 뒤: 하트·메모 읽기만, "12월 10일에 작가님께 보냈어요". 409 문장은 서버 문장 그대로 보여 줌. PIN 화면 "비밀번호 4자리", 오류 "비밀번호가 맞지 않아요"(서버 문장도 함께 바꿈). `font-display` 제거.
- [ ] **Step 5: 목록 줄** — `stageLine`에 `share_submitted_at`/`share_picked` 넘김(Task 2 테스트가 이미 문구 확인).
- [ ] **Step 6: 확인** — `npm test && npm run lint && npm run build`, 개발 서버에서 링크 만들기 → 휴대폰 폭으로 PIN·하트·장수 초과·다 골랐어요 → 작가 화면 셀렉 완료·복사 두 개(클립보드 내용 확인)·다시 열기까지 손으로 한 바퀴, 라이트/다크 스크린숏을 대표님께.

### Task 13: 사용 설명서 `/guide`

**Files:** Create `web/src/app/guide/page.tsx` (+ 필요하면 `web/src/components/app/guide/*.tsx`로 그림 조각 나눔)

**Interfaces:** Consumes `OuterShell(active="guide", width="wide")`, `BrandImg`, `Kbd`.

- [ ] **Step 1: 시안 `guide.html`을 그대로 옮김** — 차례(왼쪽 고정, 좁은 화면에선 숨김), 한눈에 보기 6칸, ★ `#names` 상자(파일 쌍·흐름 4칸·✓/✕ 비교·RAW만/카메라 두 대 안내), 1~8단계(번호 목록 + 작은 화면 그림 + 노란 번호), ★ `#lr` 상자(4단계), 자주 묻는 질문(`<details>`). 사진은 `BrandImg name="guide/s01.jpg"`…`s13.jpg`(대응은 `사진 자리/README.md` 표). 단축키 표는 `SHORTCUTS`와 같은 값. 로그인 없이 열림(`useMe` 쓰지 않음), `OuterShell`의 계정 메뉴는 로그인 상태일 때만.
- [ ] **Step 2: 연결** — `OuterShell` 내비 "사용 설명서", `WorkShell` 단축키 표 아래 "사용 설명서 →", 업로드 화면 "자세히 →"(Task 9), 다운로드 화면 "자세히 →"(Task 12).
- [ ] **Step 3: 확인** — lint·build, 1280px·375px 폭, 라이트/다크, `#names`·`#lr` 바로 가기, 사진 파일이 없을 때 빈 칸으로 보임. 스크린숏을 대표님께.

### Task 14: 옛 말 · 옛 스타일 쓸어 내기

**Files:** Create `web/test/old-words.test.ts`; Modify 걸리는 모든 파일(`web/src/**`, `server/src/**`의 사용자에게 보이는 한국어 문장, `web/src/content/legal.ts`), `globals.css`(임시 별칭 제거)

- [ ] **Step 1: 검사 테스트 쓰기** — `web/src`와 `../server/src`의 `.ts/.tsx/.js` 파일에서 **주석(`//`, `/* */`, `{/* */}`)을 뺀 줄** 중 한글이 든 따옴표 문자열·JSX 글자 안에 아래 말이 있으면 실패(파일:줄 목록 출력). 개인정보 처리방침의 법률 용어 "처리"(예: "개인정보 처리")는 대상이 아님 — 아래 목록의 세 묶음(`처리 중`·`처리 시작`·`처리 화면`)만:
  `조명 구역`, `구역 `(뒤에 공백, '장면'으로), `기준 컷`, `손보정`, `손본`, `손봄`, `옮기기`, `옮기는`, `옮겨`, `빼기`, `뺌`, `되살리기`, `흔들림 의심`, `의심 사진`, `확인 필요`, `처리 중`, `처리 시작`, `처리 화면`, `스타일 값`, `내보내기`, `내보낼`, `정밀 보정 요청`, `PIN`, `엔진이`.
  또 `web/src`에서 `font-display`, `theme-work`, `theme-light`, `accent-soft`, `accent-deep`가 나오면 실패.
- [ ] **Step 2: 실행 → 걸린 곳 목록 확인** (`cd web && npm test`).
- [ ] **Step 3: 걸린 곳을 설계 4절 표대로 고침** — 서버 `HttpError` 문장, 브라우저 알림, 탭 제목, 약관·처리방침 본문의 같은 말 포함. 표에 없는 경우는 같은 원칙(하는 일이 보이는 말, 해요체)으로. `globals.css`의 `--accent-*` 별칭 제거.
- [ ] **Step 4: 통과 확인** — `cd web && npm test && npm run lint && npm run build && cd ../server && npm test` → 모두 PASS.

### Task 15: DESIGN.md 고치기 + 마지막 점검

**Files:** Modify `DESIGN.md`

- [ ] **Step 1: DESIGN.md** — 설계 8절 목록대로: 맨 위 "다음 개편 결정" 교체(2026-12-08 개편 요약), 3절 라이트/다크 한 벌, 4절 토큰 표(실제 `globals.css` 값과 대비 수치), 5절 고운바탕 삭제·크기 단계, 6절 모양(바깥 카드 18px·라이트만 옅은 그림자, 작업은 붙은 패널, 위 막대 52px 그림), 7절 썸네일 글자 배지, 11절 용어 표(설계 4절) + `share` 고정 문구, 12절 단계 이름·다운로드 셀렉·`/guide`·신랑·신부 셀렉 행. 2·9·10·13절은 그대로.
- [ ] **Step 2: 마지막 점검** — `cd web && npm test && npm run lint && npm run build`, `cd server && npm test`. 개발 서버에서 모든 주소(`/login`, `/`, `/account`, `/try`, `/terms`, `/privacy`, `/guide`, `/w/<id>/upload|processing|reference|fixes|review|select|filter`, `/w/<id>/download`, `/g/<token>`)를 라이트·다크로 열어 스크린숏, 콘솔 오류 없음. 작업 화면을 마우스 없이 끝까지(기준 사진 → 직접 맞추기 → 전체 확인 → 필터 → 다운로드). `DESIGN.md` 14절 점검표 항목 체크.
- [ ] **Step 3: 대표님께 결과와 남은 일** — 라이트룸 텍스트 필터 확인(설계 5절 6, 대표님이 확인하기로 함), 브랜드 사진 15장 도착 여부.
