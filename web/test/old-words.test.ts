// 옛 말·옛 스타일 검사(2026-12-08 개편, 설계 4절). 주석을 뺀 코드에서, 한글이 든 줄에 옛 말이 남아 있으면 실패하고 파일:줄을 보여 줌.
// 개인정보 처리방침의 법률 용어 "처리"(개인정보 처리 등)는 대상이 아님 — '처리 중·처리 시작·처리 화면'만 봄.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const OLD_WORDS = [
  "조명 구역", "구역 ", "기준 컷", "손보정", "손본", "손봄", "옮기기", "옮기는", "옮겨", "빼기", "뺌", "되살리기",
  "흔들림 의심", "의심 사진", "확인 필요", "처리 중", "처리 시작", "처리 화면", "스타일 값", "내보내기", "내보낼",
  "정밀 보정 요청", "PIN", "엔진이",
];
// 옛 말이 아닌 경우: 라이트룸 메뉴 이름('내보내기'), 처리방침의 국외 이전 문장, 엔진 상태 값(next)과 비교하는 코드
const ALLOW = [/라이트룸에서 JPG로 내보낼/g, /국외로 옮겨 처리합니다/g, /next === "[^"]*"/g];   // 그 부분만 빼고 검사
const OLD_STYLES = ["font-display", "theme-work", "theme-light", "accent-soft", "accent-deep"];

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "node_modules" ? [] : files(p);
    return /\.(tsx?|js|mjs|css)$/.test(e.name) ? [p] : [];
  });
}

/** 주석을 빈칸으로 바꿈(줄 번호는 그대로). '://'(주소)는 주석으로 보지 않음 */
function stripComments(src: string): string[] {
  const noBlock = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  return noBlock.split("\n").map((l) => l.replace(/(^|[^:])\/\/.*$/, "$1"));
}

function scan(dirs: string[], words: string[], onlyHangul: boolean): string[] {
  const hits: string[] = [];
  for (const f of dirs.flatMap(files)) {
    stripComments(fs.readFileSync(f, "utf8")).forEach((raw, i) => {
      if (onlyHangul && !/[가-힣]/.test(raw)) return;
      const line = onlyHangul ? ALLOW.reduce((l, r) => l.replace(r, ""), raw) : raw;
      for (const w of words) if (line.includes(w)) hits.push(`${path.relative(ROOT, f)}:${i + 1}  「${w}」  ${line.trim().slice(0, 100)}`);
    });
  }
  return hits;
}

test("화면·서버 문장에 옛 말이 없음", () => {
  const hits = scan([path.join(ROOT, "src"), path.join(ROOT, "../server/src")], OLD_WORDS, true);
  assert.deepEqual(hits, [], `옛 말 ${hits.length}곳:\n${hits.join("\n")}`);
});

test("옛 스타일 이름이 없음", () => {
  const hits = scan([path.join(ROOT, "src")], OLD_STYLES, false);
  assert.deepEqual(hits, [], `옛 스타일 ${hits.length}곳:\n${hits.join("\n")}`);
});
