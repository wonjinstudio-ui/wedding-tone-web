// 소개 페이지 문구 검사(2026-12-08 메인 페이지, 계획 Task 2). 소스 글자만 봄.
// (가) 가격 구역에 결제 문구·시간 약속이 새어 들어오지 않게 — Task 3이 소개 페이지를 채운 뒤에도 계속 지킴
// (나) 새 고정 문구 trialFree가 COPY에 있음  (다) 질문 목록에 RAW 질문이 있음
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const HOME = path.join(ROOT, "src/components/home");

/** 주석을 빈칸으로(주석에 "COPY.payWhen은 결제가 붙을 때" 같은 메모를 써도 실패하지 않게). '://'는 주석이 아님 */
function stripComments(src: string): string {
  const noBlock = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  return noBlock.split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1")).join("\n");
}

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? files(p) : /\.(tsx?|css)$/.test(e.name) ? [p] : [];
  });
}

test("소개 페이지: 결제 문구와 시간 약속이 없음", () => {
  const banned = ["payWhen", "noPay", "결제는 다운로드할 때만", "결제하지 않아도", "분이면", "몇 분", "30분", "10분"];
  const list = files(HOME);
  assert.ok(list.length > 0, "src/components/home 아래 파일이 없음");
  const hits = list.flatMap((f) => {
    const src = stripComments(fs.readFileSync(f, "utf8"));
    return banned.filter((w) => src.includes(w)).map((w) => `${path.relative(ROOT, f)}  「${w}」`);
  });
  assert.deepEqual(hits, []);
});

test("고정 문구: 시험 운영 무료 문장이 COPY에 있음", () => {
  const src = fs.readFileSync(path.join(ROOT, "src/lib/api.ts"), "utf8");
  assert.ok(src.includes('trialFree: "지금은 시험 운영 중이라 무료예요."'));
});

test("질문 목록: RAW 질문이 있음", () => {
  const src = fs.readFileSync(path.join(ROOT, "src/content/faq.ts"), "utf8");
  assert.match(src, /key:\s*"raw"/);
});

// (라) Task 3: 가격 구역 id, 시험 운영 문장이 두 곳(가격 구역 위·바닥글), 로그인한 작가가 뒤로 가기로 돌아와도 소개 페이지에 머물지 않게 하는 부품
test("소개 페이지: #price 구역 · 시험 운영 문장 두 곳 · 로그인 확인 부품", () => {
  const src = files(HOME).map((f) => stripComments(fs.readFileSync(f, "utf8"))).join("\n");
  assert.match(src, /id="price"/);
  assert.ok((src.match(/COPY\.trialFree/g) ?? []).length >= 2, "COPY.trialFree가 두 곳보다 적음");
  assert.match(src, /queryFn:\s*api\.me,\s*retry:\s*false/);
});

// (마) Task 5: 로그인 화면은 가입·로그인만(왼쪽 소개·3단계·전후 사진은 소개 페이지로 옮김), 결혼식 목록 맨 아래 '한톤 소개' → /about
test("로그인 화면: 왼쪽 소개 없음 · 로고는 처음 화면으로 · 결혼식 목록에 '한톤 소개' 링크", () => {
  const login = stripComments(fs.readFileSync(path.join(ROOT, "src/app/login/form.tsx"), "utf8"));
  for (const w of ["HOW", "BrandImg", "login-before", "login-after", "같은 톤 같은 밝기로"]) assert.ok(!login.includes(w), `로그인 화면에 「${w}」가 남아 있음`);
  assert.match(login, /<Link href="\/"[^>]*><Logo/);
  const list = stripComments(fs.readFileSync(path.join(ROOT, "src/app/weddings/page.tsx"), "utf8"));
  assert.match(list, /<Link href="\/about"[^>]*>한톤 소개<\/Link>/);
});
