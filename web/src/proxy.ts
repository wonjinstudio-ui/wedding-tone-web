// 요청 가로채기(Next 16의 proxy, 2026-12-08 메인 페이지, 설계 3-1): `/`에서 로그인 쿠키가 있으면 소개 페이지를 그리지 않고 바로 결혼식 목록으로
import { NextResponse, type NextRequest } from "next/server";
import { entryRedirect, SESSION_COOKIE } from "@/lib/entry";

export function proxy(request: NextRequest) {
  const to = entryRedirect(request.nextUrl.pathname, request.cookies.has(SESSION_COOKIE));
  return to ? NextResponse.redirect(new URL(to, request.url)) : NextResponse.next();
}

export const config = { matcher: ["/"] };
