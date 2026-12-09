"use client";
// 의견 보내기(2026-12-09 베타): 작업 화면·바깥 화면 위 막대의 버튼 → 글칸 하나. 지금 화면 주소와 결혼식 id를 함께 보내
// 어느 화면 이야기인지 알 수 있게 함. 운영자는 서버에서 `hantone feedback`으로 읽음(server/src/feedback.js)
import { usePathname } from "next/navigation";
import { useState } from "react";
import { MessageSquare } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api, ApiError } from "@/lib/api";

export const FEEDBACK_MAX = 2000;

/** compact: 좁은 화면(작업 화면 위 막대)에서는 아이콘만, 넓으면(xl) 글자도 */
export function FeedbackButton({ weddingId, className, compact = false }: { weddingId?: string; className?: string; compact?: boolean }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [err, setErr] = useState<string | null>(null);

  function change(o: boolean) {
    setOpen(o);
    if (!o && state === "sent") { setText(""); setState("idle"); }
    if (!o) setErr(null);
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null); setState("busy");
    try {
      await api.feedback(text.trim(), path, weddingId);
      setState("sent");
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : "보내지 못했어요. 잠시 뒤에 다시 시도해 주세요");
      setState("idle");
    }
  }

  return (
    <>
      <button type="button" onClick={() => change(true)} aria-label={compact ? "의견 보내기" : undefined} title="의견 보내기"
        className={cn("flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-[13px] text-text-2 hover:bg-hover hover:text-text", className)}>
        <MessageSquare aria-hidden className="size-4" /> <span className={compact ? "hidden xl:inline" : undefined}>의견 보내기</span>
      </button>
      <Dialog open={open} onOpenChange={change}>
        <DialogContent className="rounded-xl bg-panel p-5 text-text sm:max-w-md">
          <DialogHeader>
            <DialogTitle>의견 보내기</DialogTitle>
            <DialogDescription className="text-text-2">
              불편한 점, 결과가 이상한 사진, 있으면 좋겠는 기능을 편하게 적어 주세요. 지금 보고 있는 화면도 함께 전해져요.
            </DialogDescription>
          </DialogHeader>
          {state === "sent" ? (
            <div className="space-y-4">
              <p role="status" className="text-[14px]">고마워요. 잘 받았어요. 읽고 다음 고칠 것에 반영할게요.</p>
              <Button onClick={() => change(false)} className="h-10 w-full rounded-lg">닫기</Button>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-3">
              <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={FEEDBACK_MAX} rows={6} autoFocus
                aria-label="의견" placeholder="예: 기준 사진 고르는 화면에서 어느 장면인지 헷갈렸어요"
                className="w-full resize-y rounded-lg border border-line-strong/50 bg-page p-3 text-[14px] leading-relaxed outline-none placeholder:text-text-3 focus-visible:border-text" />
              <div className="flex items-center justify-between gap-3">
                <span className="tnum text-[12px] text-text-3">{text.length.toLocaleString()} / {FEEDBACK_MAX.toLocaleString()}</span>
                <Button type="submit" disabled={!text.trim() || state === "busy"} className="h-10 rounded-lg px-5">
                  {state === "busy" ? "보내는 중…" : "보내기"}
                </Button>
              </div>
              {err && <p role="alert" className="text-sm text-danger-fg">{err}</p>}
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
