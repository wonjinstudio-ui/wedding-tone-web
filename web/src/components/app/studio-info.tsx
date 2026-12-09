"use client";
// 작가 정보(2026-12-09 대표님): 스튜디오 이름·연락처·이메일을 적고, 원하면 신랑·신부 페이지에 보이기.
// 계정에 하나만 저장 — 한 번 적으면 모든 결혼식 링크에 같이 보여요.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, Loader2, Pencil, Store } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api, ApiError, type AccountPrefs, type Studio } from "@/lib/api";
import { cn } from "@/lib/utils";

const EMPTY: Studio = { name: "", phone: "", email: "", show: true };
const field = "h-10 w-full rounded-lg border border-line-strong bg-bg px-3 text-sm outline-none focus:border-text";

/** linkOpen: 이미 보낸 링크가 있으면, 고친 내용이 그 링크에 바로 보인다고 알려 줌(새 링크 필요 없음) */
export function StudioInfo({ linkOpen }: { linkOpen?: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["prefs"], queryFn: api.prefs, staleTime: 60_000, refetchOnWindowFocus: false });
  const saved = q.data?.prefs.studio ?? null;
  const [draft, setDraft] = useState<Studio | null>(null);
  const [busy, setBusy] = useState(false);
  if (!q.isSuccess) return null;

  const filled = !!saved && !!(saved.name || saved.phone || saved.email);
  const shown = filled && saved!.show;

  async function save(next: Studio) {
    setBusy(true);
    try {
      const r = await api.savePrefs({ studio: next });
      qc.setQueryData<{ prefs: AccountPrefs }>(["prefs"], r);
      setDraft(null);
      const visible = next.show && !!(next.name || next.phone || next.email);
      toast(visible ? (linkOpen ? "저장했어요. 이미 보낸 링크에도 바로 보여요" : "저장했어요. 신랑·신부 페이지에 보여요") : (linkOpen ? "저장했어요. 이미 보낸 링크에서도 안 보여요" : "저장했어요"));
    } catch (x) { toast.error(x instanceof ApiError ? x.message : "저장하지 못했어요. 잠시 뒤 다시 시도해 주세요"); }
    setBusy(false);
  }

  if (!draft) {
    // 눈에 띄게: 아이콘 + 두 줄 + 버튼(2026-12-09 대표님 '너무 눈에 안 띈다')
    return (
      <div className="mt-5 flex items-center gap-3 rounded-xl border border-line bg-raised/60 p-3.5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-panel text-text shadow-card" aria-hidden><Store className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
            작가 정보
            {filled ? (
              <span className={cn("flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium", shown ? "bg-success-fg/12 text-success-fg" : "bg-panel text-text-3")}>
                {shown ? <Eye className="size-3" /> : <EyeOff className="size-3" />}{shown ? "신랑·신부 페이지에 보여요" : "안 보여요"}
              </span>
            ) : <span className="text-xs font-normal text-text-3">선택</span>}
          </p>
          <p className="mt-0.5 truncate text-[13px] text-text-2">
            {!filled ? "스튜디오 이름·연락처·이메일을 신랑·신부 페이지에 보여 줄 수 있어요" : [saved!.name, saved!.phone, saved!.email].filter(Boolean).join(" · ")}
          </p>
        </div>
        <Button variant={filled ? "secondary" : "default"} className="h-9 shrink-0 rounded-[10px] text-[13px]" onClick={() => setDraft(saved ?? EMPTY)}>
          <Pencil />{filled ? "고치기" : "적기"}
        </Button>
      </div>
    );
  }


  const set = (p: Partial<Studio>) => setDraft({ ...draft, ...p });
  return (
    <div className="mt-5 border-t border-line pt-4">
      <p className="flex items-center gap-2 text-sm font-semibold"><Store className="size-4" aria-hidden />작가 정보 <span className="font-normal text-text-3">(선택)</span></p>
      <p className="mt-1 text-[13px] leading-relaxed text-text-3">적은 칸만 신랑·신부 페이지 위쪽에 보여요. 계정에 저장돼 모든 결혼식 링크에 같이 보여요.{linkOpen && <><br /><b className="font-medium text-text-2">이미 보낸 링크에도 저장하는 즉시 바뀌어요.</b> 새 링크를 다시 보내지 않아도 돼요.</>}</p>
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
        <label className="text-[13px] text-text-2">스튜디오 이름
          <input className={field + " mt-1"} maxLength={40} value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder="예: 봄날 스튜디오" />
        </label>
        <label className="text-[13px] text-text-2">연락처
          <input className={field + " mt-1 tnum"} type="tel" inputMode="tel" maxLength={30} value={draft.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="010-0000-0000" />
        </label>
        <label className="text-[13px] text-text-2">이메일
          <input className={field + " mt-1"} type="email" maxLength={100} value={draft.email} onChange={(e) => set({ email: e.target.value })} placeholder="hello@studio.com" />
        </label>
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-4 accent-current" checked={draft.show} onChange={(e) => set({ show: e.target.checked })} />
        신랑·신부 페이지에 보이기
      </label>
      <div className="mt-3 flex gap-2">
        <Button className="h-9 rounded-[10px] text-[13px]" disabled={busy} onClick={() => save(draft)}>{busy && <Loader2 className="animate-spin" />}저장</Button>
        <Button variant="ghost" className="h-9 rounded-[10px] text-[13px]" disabled={busy} onClick={() => setDraft(null)}>취소</Button>
      </div>
    </div>
  );
}
