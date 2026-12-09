"use client";
// 바깥 화면 틀(2026-12-08 개편, 설계 3-2): 위 내비 60px — 로고 · 결혼식 · 사용 설명서 · 오른쪽 계정 메뉴(안에 화면 모드 바꾸기)
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { BookOpen, Images } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTheme } from "next-themes";
import { cn } from "cn";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { api } from "@/lib/api";
import { LIST } from "@/lib/entry";
import { INVITE_KEY } from "@/lib/invite";
import { Logo } from "./bits";
import { FeedbackButton } from "./feedback";
import { useMounted } from "./theme";

export function OuterShell({ children, active, width = "narrow", themeToggle = true }: {
  children: React.ReactNode; active?: "weddings" | "guide"; width?: "narrow" | "wide"; themeToggle?: boolean;
}) {
  const box = width === "wide" ? "max-w-[1200px]" : "max-w-[1040px]";
  // 로고: 로그인했으면 결혼식 목록, 안 했으면 소개 페이지(설계 3-1). 사용 설명서·약관·체험은 로그인 없이도 열림. 계정 메뉴와 같은 키라 한 번만 읽음
  const me = useQuery({ queryKey: ["me"], queryFn: api.me, retry: false });
  const signedIn = !!me.data?.user;
  // 로그인했으면 기억해 둔 초대 코드는 필요 없음(카카오·구글로 가입하면 로그인 화면이 지울 기회가 없음)
  useEffect(() => { if (signedIn) try { localStorage.removeItem(INVITE_KEY); } catch { /* 없음 */ } }, [signedIn]);
  return (
    <div className="min-h-screen bg-page text-text">
      <header className="sticky top-0 z-30 border-b border-line bg-page/85 backdrop-blur-md">
        <nav className={cn("mx-auto flex h-[60px] items-center gap-4 px-4 sm:gap-7 sm:px-6", box)} aria-label="주 메뉴">
          <Link href={signedIn ? LIST : "/"} aria-label={signedIn ? "내 결혼식으로" : "한톤 처음 화면"} className="mr-2"><Logo /></Link>
          <NavLink href={LIST} on={active === "weddings"}><Images className="hidden size-4 sm:block" aria-hidden />내 결혼식</NavLink>
          <NavLink href="/guide" on={active === "guide"}><BookOpen className="hidden size-4 sm:block" aria-hidden />사용 설명서</NavLink>
          <span className="flex-1" />
          {signedIn && <FeedbackButton className="-mr-3" />}
          <AccountMenu themeToggle={themeToggle} />
        </nav>
      </header>
      <main className={cn("mx-auto px-6 pb-24", box)}>{children}</main>
    </div>
  );
}

function NavLink({ href, on, children }: { href: string; on: boolean; children: React.ReactNode }) {
  return (
    <Link href={href} aria-current={on ? "page" : undefined}
      className={cn("flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[14px] transition-colors", on ? "font-semibold text-text" : "text-text-2 hover:text-text")}>
      {children}
    </Link>
  );
}

function AccountMenu({ themeToggle }: { themeToggle: boolean }) {
  // 로그인 안 해도 열리는 화면(약관·사용 설명서)이 있어 /login으로 보내지 않음(useMe와 같은 키)
  const me = useQuery({ queryKey: ["me"], queryFn: api.me, retry: false });
  const router = useRouter();
  const qc = useQueryClient();
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useMounted();
  const dark = mounted && resolvedTheme === "dark";
  const user = me.data?.user;
  if (me.isLoading) return <span className="size-8" />;
  if (!user) return <Link href="/login" className="text-[14px] font-medium text-text-2 hover:text-text">로그인</Link>;
  const name = user.name || user.email || "내 계정";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label="계정 메뉴"
        className="grid size-8 place-items-center rounded-full bg-raised text-[13px] font-semibold text-text hover:bg-hover">
        {name.slice(0, 1).toUpperCase()}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {/* GroupLabel은 Group 안에서만 동작(밖에 두면 메뉴를 여는 순간 화면 전체 오류, 2026-12-08 사용성 시험) */}
        <DropdownMenuGroup>
          <DropdownMenuLabel className="truncate text-text-3">{user.email ?? user.name}</DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuItem onClick={() => router.push("/account")}>계정</DropdownMenuItem>
        {themeToggle && (
          <DropdownMenuItem onClick={() => setTheme(dark ? "light" : "dark")} closeOnClick={false}>
            {dark ? "라이트 모드로 바꾸기" : "다크 모드로 바꾸기"}
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={async () => { await api.logout(); qc.clear(); router.replace("/login"); }}>로그아웃</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
