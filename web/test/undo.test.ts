// ⌘Z / Ctrl+Z 되돌리기 기록(2026-12-09 베타 의견). 잇따른 변경(드래그 한 번, 화살표 연타)은 한 단계로 묶음
import { test } from "node:test";
import assert from "node:assert/strict";
import { UndoHistory } from "../src/lib/undo.ts";

test("처음 본 값은 기록하지 않음", () => {
  const h = new UndoHistory<number>(600);
  h.observe("a", 1, 0);
  assert.equal(h.undo("a"), undefined);
});

test("드래그처럼 0.6초 안에 이어진 변경은 한 단계", () => {
  const h = new UndoHistory<number>(600);
  h.observe("a", 0, 0);
  h.observe("a", 1, 1000);
  h.observe("a", 2, 1100);
  h.observe("a", 3, 1500);
  assert.equal(h.undo("a"), 0);
  assert.equal(h.undo("a"), undefined);
});

test("쉬었다가 바꾸면 새 단계", () => {
  const h = new UndoHistory<number>(600);
  h.observe("a", 0, 0);
  h.observe("a", 1, 1000);
  h.observe("a", 2, 3000);
  assert.equal(h.undo("a"), 1);
  assert.equal(h.undo("a"), 0);
});

test("되돌린 값이 화면에 반영돼도 새 단계로 기록하지 않음, 다시 하기 가능", () => {
  const h = new UndoHistory<number>(600);
  h.observe("a", 0, 0);
  h.observe("a", 5, 1000);
  assert.equal(h.undo("a"), 0);
  h.observe("a", 0, 1100);           // 되돌린 값이 들어옴
  assert.equal(h.undo("a"), undefined);
  assert.equal(h.redo("a"), 5);
  h.observe("a", 5, 1200);
  assert.equal(h.undo("a"), 0);
});

test("새로 바꾸면 다시 하기 기록은 지움", () => {
  const h = new UndoHistory<number>(600);
  h.observe("a", 0, 0);
  h.observe("a", 5, 1000);
  h.undo("a"); h.observe("a", 0, 1100);
  h.observe("a", 7, 5000);
  assert.equal(h.redo("a"), undefined);
  assert.equal(h.undo("a"), 0);
});

test("장면(사진)마다 따로 기록", () => {
  const h = new UndoHistory<{ v: number }>(600);
  h.observe("z1", { v: 0 }, 0);
  h.observe("z1", { v: 1 }, 1000);
  h.observe("z2", { v: 10 }, 1100);
  h.observe("z2", { v: 11 }, 3000);
  assert.deepEqual(h.undo("z2"), { v: 10 });
  assert.deepEqual(h.undo("z1"), { v: 0 });
});

test("같은 값이 다시 들어오면(저장 뒤 새로 불러오기) 기록하지 않음", () => {
  const h = new UndoHistory<{ v: number }>(600);
  h.observe("a", { v: 1 }, 0);
  h.observe("a", { v: 1 }, 5000);
  assert.equal(h.undo("a"), undefined);
});
