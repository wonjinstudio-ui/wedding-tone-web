"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider, useResolvedTheme } from "./theme";

export function Providers({ children }: { children: React.ReactNode }) {
  const [qc] = useState(() => new QueryClient({
    defaultOptions: { queries: { retry: (n, e: unknown) => (e as { status?: number })?.status !== 401 && n < 2, refetchOnWindowFocus: false } },
  }));
  return (
    <ThemeProvider>
      <QueryClientProvider client={qc}>
        <TooltipProvider delay={400}>{children}</TooltipProvider>
        <ThemedToaster />
      </QueryClientProvider>
    </ThemeProvider>
  );
}

/** 알림 상자도 지금 화면 모드를 따름 */
function ThemedToaster() {
  const t = useResolvedTheme();
  return <Toaster position="bottom-center" theme={t ?? "system"} />;
}
