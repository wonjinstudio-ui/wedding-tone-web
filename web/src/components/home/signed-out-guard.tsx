"use client";
// 로그인한 작가가 로그인하지 않은 소개 페이지(`/`)에 머물지 않게(2026-12-08 메인 페이지, 설계 3-1·6).
// 소개 페이지에서 로그인한 뒤 브라우저 '뒤로'를 누르면 Next가 저장해 둔 `/` 화면을 그대로 꺼내서 proxy.ts가 돌지 않음 → 여기서 확인해 결혼식 목록으로.
// `/about`이면 목록으로 보내지 않고 서버 그림을 다시 받아 로그인한 모양('결혼식 목록으로')으로 바꿈.
// useMe는 401이면 /login으로 보내므로 쓰지 않음(로그인 안 한 사람은 소개 페이지에 그대로 있어야 함). 그리는 것은 없음
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { LIST } from "@/lib/entry";

export function SignedOutGuard() {
  const router = useRouter();
  const path = usePathname();
  const me = useQuery({ queryKey: ["me"], queryFn: api.me, retry: false });
  const signedIn = !!me.data?.user;
  useEffect(() => {
    if (!signedIn) return;
    if (path === "/about") router.refresh(); else router.replace(LIST);
  }, [signedIn, path, router]);
  return null;
}
