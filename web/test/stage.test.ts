// 결혼식 목록 줄의 단계 문구(2026-12-08 개편, 설계 4절 용어)
import { test } from "node:test";
import assert from "node:assert/strict";
import { stageLine } from "../src/lib/stage.ts";

test("단계 문구", () => {
  assert.deepEqual(stageLine({ stage: "exported" }), { text: "다운로드할 수 있어요", tone: "good" });
  assert.deepEqual(stageLine({ stage: "analyzing", job: { progress: 0.62 } }), { text: "사진 분석하는 중 · 62%", tone: "busy", progress: 0.62 });
  assert.equal(stageLine({ stage: "editing" }).text, "보정할 차례");
  assert.equal(stageLine({ stage: "learning" }).text, "나머지 사진에 적용하는 중");
  assert.equal(stageLine({ stage: "exporting", job: { progress: 0.3 } }).text, "다운로드 파일 만드는 중 · 30%");
  assert.equal(stageLine({ stage: "analyze_failed" }).tone, "bad");
  assert.equal(stageLine({ stage: "uploading" }).text, "올리기 전");
  assert.equal(stageLine({ stage: "deleting" }).tone, "idle");
});

test("신랑·신부 셀렉이 끝나면 그 줄을 먼저 보여 줌", () => {
  assert.deepEqual(stageLine({ stage: "exported", share_submitted_at: "2026-12-10T01:00:00Z", share_picked: 30 }), { text: "신랑·신부 셀렉 완료 · 30장", tone: "good" });
});
