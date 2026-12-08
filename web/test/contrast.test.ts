// 디자인 토큰 대비 검사(2026-12-08 개편). globals.css의 라이트/다크 블록에서 무채색 oklch 값을 읽어 WCAG 2 대비비를 계산.
// 무채색 oklch(L% 0 0)의 휘도 Y = (L/100)^3.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const css = fs.readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");

function block(theme: "light" | "dark"): string {
  const sel = theme === "light" ? /:root,\s*\[data-theme="light"\]\s*\{([^}]*)\}/ : /\[data-theme="dark"\]\s*\{([^}]*)\}/;
  const m = css.match(sel);
  assert.ok(m, `${theme} 블록이 없어요`);
  return m[1];
}
function oklch(theme: "light" | "dark", name: string): [number, number] {
  const m = block(theme).match(new RegExp(`${name}:\\s*oklch\\(([\\d.]+)%\\s+([\\d.]+)`));
  assert.ok(m, `${theme} ${name} 값이 없어요`);
  return [Number(m[1]), Number(m[2])];
}
const L = (t: "light" | "dark", n: string) => oklch(t, n)[0];
const Y = (l: number) => (l / 100) ** 3;
const ratio = (t: "light" | "dark", fg: string, bg: string) => {
  const [a, b] = [Y(L(t, fg)), Y(L(t, bg))].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
};

test("두 테마 모두 글자 4.5:1, 입력칸 테두리 3:1", () => {
  for (const t of ["light", "dark"] as const) {
    for (const fg of ["--text", "--text-2", "--text-3"]) for (const bg of ["--panel", "--bg", "--page"]) {
      assert.ok(ratio(t, fg, bg) >= 4.5, `${t} ${fg}/${bg} = ${ratio(t, fg, bg).toFixed(2)}`);
    }
    assert.ok(ratio(t, "--line-strong", "--panel") >= 3, `${t} line-strong = ${ratio(t, "--line-strong", "--panel").toFixed(2)}`);
  }
});

test("회색 토큰은 모두 채도 0", () => {
  const color = /^--(z\d|danger|danger-fg|success-fg|warn-fg)$/;
  for (const t of ["light", "dark"] as const) {
    for (const m of block(t).matchAll(/(--[\w-]+):\s*oklch\(([\d.]+)%\s+([\d.]+)/g)) {
      if (color.test(m[1])) continue;
      assert.equal(Number(m[3]), 0, `${t} ${m[1]} 채도 ${m[3]}`);
    }
  }
});

test("캔버스 기본값: 다크 27%, 라이트 92%", () => {
  assert.equal(L("dark", "--canvas"), 27);
  assert.equal(L("light", "--canvas"), 92);
});
