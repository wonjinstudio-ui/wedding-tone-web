// ① 가입·로그인 — 바깥 화면(2026-12-08 개편, 시안 screens-v4 '로그인'). 전후 사진은 public/brand/login-before.jpg·login-after.jpg(대표님이 만든 그림, 고객 사진 아님)
import { Suspense } from "react";
import { LoginForm } from "./form";

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
