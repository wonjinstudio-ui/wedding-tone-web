// 비밀번호 다시 만들기(2026-12-09 베타): 운영자가 보낸 링크(/login/reset?token=…, 24시간·한 번)로 새 비밀번호를 정함
import { Suspense } from "react";
import { ResetForm } from "./form";

export const metadata = { title: "비밀번호 다시 만들기 · 한톤", robots: { index: false }, referrer: "no-referrer" as const };

export default function ResetPage() {
  return <Suspense><ResetForm /></Suspense>;
}
