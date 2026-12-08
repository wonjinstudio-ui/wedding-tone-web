// 소개 페이지 `/about`(2026-12-08 메인 페이지, 설계 3-1): `/`와 같은 화면. 로그인 쿠키가 있어도 보내지 않고 보여 줌 —
// 쿠키가 있으면 오른쪽 위와 버튼이 '결혼식 목록으로'(쿠키가 있는지만 봄, 만료된 쿠키는 목록 화면의 401 흐름이 처리)
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { homeMetadata, Landing } from "@/components/home/landing";
import { SESSION_COOKIE } from "@/lib/entry";

// 같은 내용이 `/`에도 있으므로 검색 엔진에는 `/`를 대표 주소로
export const metadata: Metadata = { ...homeMetadata, alternates: { canonical: "/" } };

export default async function About() {
  const signedIn = (await cookies()).has(SESSION_COOKIE);
  return <Landing signedIn={signedIn} />;
}
