// ① 가입·로그인 — 바깥 화면. 2026-12-08 메인 페이지 계획 Task 5로 가운데 한 칸만 남김(큰 제목·3단계·전후 사진은 소개 페이지 / · /about으로 옮김)
import { Suspense } from "react";
import { LoginForm } from "./form";

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
