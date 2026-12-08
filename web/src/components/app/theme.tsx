"use client";
// 라이트/다크(2026-12-08 개편, DESIGN.md 3절): 기본은 운영체제 설정, 작가가 바꾸면 이 브라우저에 기억.
// html[data-theme="light"|"dark"]에 토큰이 걸림(globals.css).
import { ThemeProvider as NextThemes, useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemes attribute="data-theme" defaultTheme="system" enableSystem storageKey="ht-theme" disableTransitionOnChange>
      {children}
    </NextThemes>
  );
}

const subscribe = () => () => {};
/** 서버 그림과 첫 화면이 어긋나지 않게: 마운트 뒤에만 true */
export function useMounted() {
  return useSyncExternalStore(subscribe, () => true, () => false);
}

/** 해/달 버튼. 마운트 전에는 같은 크기의 빈 버튼(테마를 모를 때 그림이 바뀌어 번쩍이지 않게) */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useMounted();
  const dark = mounted && resolvedTheme === "dark";
  const label = dark ? "라이트 모드로 바꾸기" : "다크 모드로 바꾸기";
  return (
    <button type="button" onClick={() => setTheme(dark ? "light" : "dark")} aria-label={mounted ? label : "화면 모드 바꾸기"} title={mounted ? label : undefined}
      className={cn("grid size-8 place-items-center rounded-md text-text-2 hover:bg-hover hover:text-text", className)}>
      {mounted ? (dark ? <Sun className="size-[17px]" /> : <Moon className="size-[17px]" />) : null}
    </button>
  );
}

/** 지금 보이는 모드(마운트 전에는 null) */
export function useResolvedTheme(): "light" | "dark" | null {
  const { resolvedTheme } = useTheme();
  return useMounted() ? (resolvedTheme === "dark" ? "dark" : "light") : null;
}
