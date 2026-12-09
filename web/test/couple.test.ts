// 신랑·신부 현황(2026-12-09 대표님: 보낸 뒤 작가가 지금 상황을 알 수 있게, 열어 봤는지까지)
import { test } from "node:test";
import assert from "node:assert/strict";
import { ago, coupleLine, coupleOf, coupleStep, coupleTone } from "../src/lib/couple.ts";

const base = { open: true, opened_at: null, picked: 0, limit: 30, submitted_at: null };

test("단계: 보냄 → 열어 봄 → 고르는 중 → 다 골랐어요", () => {
  assert.equal(coupleStep(base), 0);
  assert.equal(coupleStep({ ...base, opened_at: "2026-12-09T10:00:00+00:00" }), 1);
  assert.equal(coupleStep({ ...base, opened_at: "2026-12-09T10:00:00+00:00", picked: 3 }), 2);
  assert.equal(coupleStep({ ...base, picked: 3, submitted_at: "2026-12-09T11:00:00+00:00" }), 3);
});

test("링크가 없으면 단계 없음, 다 고른 뒤 링크를 꺼도 완료로", () => {
  assert.equal(coupleStep({ ...base, open: false }), null);
  assert.equal(coupleStep({ ...base, open: false, picked: 5, submitted_at: "2026-12-09T11:00:00+00:00" }), 3);
});

test("목록 한 줄", () => {
  assert.equal(coupleLine(base), "신랑·신부 링크 보냄 · 아직 안 열어 봤어요");
  assert.equal(coupleLine({ ...base, opened_at: "x" }), "신랑·신부가 링크를 열어 봤어요");
  assert.equal(coupleLine({ ...base, opened_at: "x", picked: 12 }), "신랑·신부 고르는 중 · 12 / 30장");
  assert.equal(coupleLine({ ...base, opened_at: "x", picked: 12, limit: null }), "신랑·신부 고르는 중 · 12장");
  assert.equal(coupleLine({ ...base, picked: 30, submitted_at: "x" }), "신랑·신부 셀렉 완료 · 30장");
  assert.equal(coupleLine({ ...base, open: false }), null);
});

test("목록 줄 값으로, 점 색", () => {
  assert.deepEqual(coupleOf({ share_open: true, share_picked: 2, share_limit: 30 }), { open: true, opened_at: null, picked: 2, limit: 30, submitted_at: null });
  assert.equal(coupleStep(coupleOf({})), null);                                   // 링크를 만들기 전
  assert.equal(coupleTone(base), "idle");
  assert.equal(coupleTone({ ...base, opened_at: "x" }), "busy");
  assert.equal(coupleTone({ ...base, submitted_at: "x" }), "good");
});

test("얼마 전", () => {
  const now = Date.parse("2026-12-09T12:00:00Z");
  assert.equal(ago("2026-12-09T11:59:30+00:00", now), "방금");
  assert.equal(ago("2026-12-09T11:45:00+00:00", now), "15분 전");
  assert.equal(ago("2026-12-09T09:00:00+00:00", now), "3시간 전");
  assert.equal(ago("2026-12-06T12:00:00+00:00", now), "3일 전");
});
