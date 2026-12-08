// 결혼식 목록 주소 검사(2026-12-08 메인 페이지, 설계 3-1): 목록은 `/weddings`(LIST)로 옮겼으므로, 목록으로 가려고 `/`를 쓰는 곳이 남아 있으면 실패하고 파일:줄을 보여 줌.
// 예외: src/components/home/ 안(소개 페이지의 로고는 `/`로 감), 그리고 로그인 화면(app/login/form.tsx)에서 aria-label="한톤 처음 화면"이 붙은 로고 줄(일부러 소개 페이지로 보냄).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const SRC = path.join(ROOT, "src");
/** 목록으로 가려고 `/`(또는 `/?new=1`)를 쓰는 모양: 따옴표 세 가지, href·replace·push·redirect·location 모두 */
const OLD = /(href=\{?|replace\(|push\(|redirect\(|assign\(|location\.href\s*=\s*)["'`]\/(["'`]|\?new)/;
const SKIP = [path.join(SRC, "components", "home") + path.sep];
/** 일부러 소개 페이지(`/`)로 보내는 로고 링크 표시 */
const HOME_LABEL = 'aria-label="한톤 처음 화면"';
/** 예외는 로그인 화면 로고 한 곳만(다른 화면 로고는 목록으로 가야 함, 설계 3-1) */
const LOGIN_FORM = path.join(SRC, "app", "login", "form.tsx");

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return files(p);
    return /\.tsx?$/.test(e.name) ? [p] : [];
  });
}

/** 주석을 빈칸으로 바꿈(줄 번호는 그대로). '://'(주소)는 주석으로 보지 않음 */
function stripComments(src: string): string[] {
  const noBlock = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  return noBlock.split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1"));
}

test("화면에서 결혼식 목록으로 갈 때 옛 주소 `/`를 쓰지 않음", () => {
  const hits: string[] = [];
  for (const f of files(SRC)) {
    if (SKIP.some((s) => f.startsWith(s))) continue;
    stripComments(fs.readFileSync(f, "utf8")).forEach((line, i) => {
      const m = line.match(OLD);
      if (m && !(f === LOGIN_FORM && line.includes(HOME_LABEL))) hits.push(`${path.relative(ROOT, f)}:${i + 1}  「${m[0]}」  ${line.trim().slice(0, 100)}`);
    });
  }
  assert.deepEqual(hits, [], `옛 주소 ${hits.length}곳:\n${hits.join("\n")}`);
});

test("카카오·구글 로그인 뒤 서버가 `/`가 아니라 결혼식 목록으로 보냄", () => {
  const src = fs.readFileSync(path.join(ROOT, "../server/src/auth.js"), "utf8");
  assert.ok(!src.includes("${ctx.cfg.webOrigin}/`"), "server/src/auth.js에 `${ctx.cfg.webOrigin}/`가 남아 있음");
  assert.ok(src.includes("${ctx.cfg.webOrigin}/weddings`"), "server/src/auth.js가 `${ctx.cfg.webOrigin}/weddings`로 보내지 않음");
});
