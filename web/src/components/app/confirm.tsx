"use client";
// 화면 안 확인 창. 브라우저 기본 confirm()은 휴대폰에서 'localhost:5173 내용:'처럼 떠서 어색하고 믿음이 덜 갔음(2026-12-08 사용성 시험).
// 쓰는 법: const [ask, confirmEl] = useConfirm(); … if (!(await ask({ title, body, ok }))) return; … return <>{confirmEl}…</>
import { useCallback, useRef, useState } from "react";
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
          <Button variant="ghost" className="h-11 rounded-xl" onClick={() => done(false)}>{cur?.cancel ?? "취소"}</Button>
          <Button autoFocus variant={cur?.danger ? "destructive" : "default"} className="h-11 rounded-xl px-5" onClick={() => done(true)}>{cur?.ok}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
  return [ask, el];
}
