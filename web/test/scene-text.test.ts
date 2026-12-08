// 기준 사진 화면의 장면 이름(2026-12-08: 색온도 기록 없는 카메라)
import { test } from "node:test";
import assert from "node:assert/strict";
import { sceneText } from "../src/lib/scene-text.ts";

test("색온도가 있으면 빛의 색 + 밝기", () => {
  const all = [{ cct: 3200, ev: 6 }, { cct: 5200, ev: 8 }, { cct: 5300, ev: 10 }];
  assert.equal(sceneText(all[0], all), "노란 조명 · 어두운 곳");
  assert.equal(sceneText(all[1], all), "흰 빛");
  assert.equal(sceneText(all[2], all), "흰 빛 · 밝은 곳");
});

test("색온도 기록이 없으면(소니·후지필름) 색 말 없이 밝기만", () => {
  const all = [{ cct: null, ev: 6 }, { cct: null, ev: 8 }, { cct: null, ev: 10 }];
  assert.equal(sceneText(all[0], all), "어두운 곳");
  assert.equal(sceneText(all[1], all), "보통 밝기");
  assert.equal(sceneText(all[2], all), "밝은 곳");
  assert.equal(sceneText({ cct: null, ev: null }, all), "보통 밝기");
});
