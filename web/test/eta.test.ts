// 다운로드 남은 시간(2026-12-09 대표님: 몇 분 남았는지 표시)
import { test } from "node:test";
import assert from "node:assert/strict";
import { etaText, remainingMin } from "../src/lib/eta.ts";

test("지난 시간 × 남은 몫 ÷ 한 몫, 분은 올림", () => {
  assert.equal(remainingMin(0.25, 120), 6);          // 2분에 25% → 6분 남음
  assert.equal(remainingMin(0.5, 130), 3);           // 2분 10초 남음 → 3분
});

test("막 시작했거나 시간을 모르면 계산하지 않음", () => {
  assert.equal(remainingMin(0.01, 60), null);        // 첫 단계(연사 묶음 계산)는 진행률이 거의 안 움직임
  assert.equal(remainingMin(0.3, 10), null);
  assert.equal(remainingMin(0.3, null), null);
  assert.equal(remainingMin(0.3, undefined), null);
});

test("거의 끝났으면 1분", () => {
  assert.equal(remainingMin(0.99, 600), 1);
  assert.equal(remainingMin(1, 600), 1);
});

test("문구", () => {
  assert.equal(etaText(null), "남은 시간 계산 중");
  assert.equal(etaText(1), "1분 안에 끝나요");
  assert.equal(etaText(12), "약 12분 남았어요");
  assert.equal(etaText(75), "약 1시간 15분 남았어요");
});
