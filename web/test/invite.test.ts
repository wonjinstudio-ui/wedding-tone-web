// 베타 초대 코드(2026-12-09): 주소의 코드 정리, 카카오·구글 시작 주소
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanInvite, oauthStart } from "../src/lib/invite.ts";

test("초대 코드: 대소문자·빈칸 무시, 이상한 글자는 버림", () => {
  assert.equal(cleanInvite(" AbC234xyzq "), "abc234xyzq");
  assert.equal(cleanInvite(null), "");
  assert.equal(cleanInvite("a&b=c"), "");
  assert.equal(cleanInvite("x".repeat(41)), "");
});

test("카카오·구글 시작 주소에 초대 코드를 붙임", () => {
  assert.equal(oauthStart("kakao", ""), "/api/auth/kakao/start");
  assert.equal(oauthStart("google", "ABC123"), "/api/auth/google/start?invite=abc123");
  assert.equal(oauthStart("google", "<x>"), "/api/auth/google/start");
});
