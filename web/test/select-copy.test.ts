// 신랑·신부가 고른 사진을 라이트룸으로 넘기는 복사 문구(2026-12-08 개편)
import { test } from "node:test";
import assert from "node:assert/strict";
import { lightroomNames, notesList } from "../src/lib/select-copy.ts";

const P = [
  { name: "IMG_7012.JPG", picked: true, note: "" },
  { name: "IMG_6978.jpg", picked: true, note: "얼굴을 조금 밝게" },
  { name: "A_0001.JPG", picked: false, note: "배경 어두워요" },
  { name: "IMG_9.v2.jpg", picked: true, note: "" },
];

test("라이트룸 검색용 이름: 하트만, 확장자 떼고, 이름순, 공백 하나", () => {
  assert.equal(lightroomNames(P), "IMG_6978 IMG_7012 IMG_9.v2");
  assert.equal(lightroomNames([]), "");
});

test("메모 포함 목록: 하트 또는 메모, 이름순, 한 줄에 하나", () => {
  assert.equal(notesList(P), "A_0001 — 배경 어두워요\nIMG_6978 — 얼굴을 조금 밝게\nIMG_7012\nIMG_9.v2");
  assert.equal(notesList([{ name: "B.jpg", picked: false, note: "  " }]), "");
});
