// 첫 주소 나누기(2026-12-08 메인 페이지, 설계 3-1): `/`에서 로그인 쿠키가 있는지만 보고 결혼식 목록으로 보냄
import { test } from "node:test";
import assert from "node:assert/strict";
import { entryRedirect, LIST, SESSION_COOKIE } from "../src/lib/entry.ts";

test("첫 주소: 로그인 쿠키가 있으면 결혼식 목록으로", () => {
  assert.equal(LIST, "/weddings");
  assert.equal(SESSION_COOKIE, "ws_session");
  assert.equal(entryRedirect("/", true), "/weddings");
  assert.equal(entryRedirect("/", false), null);
  assert.equal(entryRedirect("/about", true), null);     // 로그인해도 소개를 볼 수 있음
  assert.equal(entryRedirect("/weddings", false), null); // 쿠키 없음 처리는 목록 화면의 401 흐름이 함
});
