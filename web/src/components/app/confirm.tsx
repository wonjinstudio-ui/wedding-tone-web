"use client";
// 화면 안 확인 창. 브라우저 기본 confirm()은 휴대폰에서 'localhost:5173 내용:'처럼 떠서 어색하고 믿음이 덜 갔음(2026-12-08 사용성 시험).
// 쓰는 법: const [ask, confirmEl] = useConfirm(); … if (!(await ask({ title, body, ok }))) return; … return <>{confirmEl}…</>
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Ask = { title: string; body?: React.ReactNode; ok: string; cancel?: string; danger?: boolean };

export function useConfirm(): [(a: Ask) => Promise<boolean>, React.ReactNode] {
  const [cur, setCur] = useState<Ask | null>(null);
  const resolve = useRef<((v: boolean) => void) | null>(null);
  const ask = useCallback((a: Ask) => new Promise<boolean>((r) => { resolve.current = r; setCur(a); }), []);
  const done = (v: boolean) => { resolve.current?.(v); resolve.current = null; setCur(null); };
  const el = (
    <Dialog open={!!cur} onOpenChange={(o) => { if (!o) done(false); }}>
      <DialogContent showCloseButton={false} className="rounded-2xl p-6 sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-[18px] font-bold leading-snug tracking-[-0.02em]">{cur?.title}</DialogTitle>
          {cur?.body && <DialogDescription className="leading-relaxed text-text-2">{cur.body}</DialogDescription>}
        </DialogHeader>
        <DialogFooter className="-mx-6 -mb-6 mt-2 rounded-b-2xl border-line bg-transparent px-6 pb-6">
          {/* 위험한 일(지우기·끄기·버리기)은 Enter가 '취소'에 걸리게 — 실수로 Enter만 눌러도 안전하게(2026-12-08 점검) */}
          <Button autoFocus={!!cur?.danger} variant="ghost" className="h-11 rounded-xl" onClick={() => done(false)}>{cur?.cancel ?? "취소"}</Button>
          <Button autoFocus={!cur?.danger} variant={cur?.danger ? "destructive" : "default"} className="h-11 rounded-xl px-5" onClick={() => done(true)}>{cur?.ok}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
  return [ask, el];
}

/** 저장하지 않은 것이 있을 때 다른 화면으로 가거나 탭을 닫으면 먼저 물음(2026-12-08 점검: 기준 사진 보정값이 경고 없이 사라졌음).
 *  화면 안 링크(로고·단계 막대 등)는 클릭을 가로채 화면 안 확인 창으로, 탭 닫기·새로고침은 브라우저 기본 경고로. */
export function useLeaveGuard(active: boolean, ask: (a: Ask) => Promise<boolean>, a: Ask) {
  const router = useRouter();
  const askRef = useRef(a);
  useEffect(() => { askRef.current = a; });
  useEffect(() => {
    if (!active) return;
    const onUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || (link.target && link.target !== "_self")) return;
      const to = new URL(link.href, window.location.href);
      if (to.origin !== window.location.origin || to.pathname === window.location.pathname) return;
      e.preventDefault(); e.stopPropagation();
      void ask(askRef.current).then((ok) => { if (ok) router.push(to.pathname + to.search); });
    };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);   // 캡처 단계: Next Link가 이동하기 전에 가로챔
    return () => { window.removeEventListener("beforeunload", onUnload); document.removeEventListener("click", onClick, true); };
  }, [active, ask, router]);
}
