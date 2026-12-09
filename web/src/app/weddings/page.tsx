"use client";
// ② 결혼식 목록 — 바깥 화면(2026-12-08 개편, 시안 screens-v4 '결혼식 목록'): 큰 제목 · 무료 안내 띠 · 카드 안 줄(사진 3장 · 이름 · 단계 · 할 일 버튼 1개). DESIGN.md 12절
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Download, Gift, Heart, MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useConfirm } from "@/components/app/confirm";
import { cn } from "cn";
import { BrandImg, StageLine } from "@/components/app/bits";
import { OuterShell } from "@/components/app/outer-shell";
import { api, ApiError, COPY, fmt, renderUrl, type Wedding } from "@/lib/api";
import { coupleLine, coupleOf, coupleTone } from "@/lib/couple";
import { LIST } from "@/lib/entry";
import { stagePath, useMe } from "@/lib/hooks";

export default function Weddings() {
  const router = useRouter();
  const qc = useQueryClient();
  const me = useMe();
  const list = useQuery({
    queryKey: ["weddings"], queryFn: api.weddings, enabled: !!me.data,
    refetchInterval: (q) => (q.state.data?.weddings.some((w) => w.job && ["queued", "running"].includes(w.job.state)) ? 2000 : false),
  });
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [err, setErr] = useState<string | null>(null);

  // 빠르게 두 번 누르거나 Enter를 연달아 눌러도 한 건만 만듦(2026-12-08 점검: 두 건이 생겼음). 성공하면 화면을 옮기므로 잠근 채로 둠
  const creating = useRef(false);
  const [busy, setBusy] = useState(false);
  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (creating.current) return;
    creating.current = true; setBusy(true);
    try {
      const { wedding } = await api.createWedding(title.trim());
      await qc.invalidateQueries({ queryKey: ["weddings"] });
      router.push(`/w/${wedding.id}/upload`);
    } catch (x) { setErr(x instanceof ApiError ? x.message : "만들지 못했어요"); creating.current = false; setBusy(false); }
  }
  const newWedding = () => { setTitle(""); setErr(null); creating.current = false; setBusy(false); setOpen(true); };
  // 체험 결과의 '새 결혼식 만들기'(로그인한 작가)에서 오면 바로 이름 정하는 창을 엶
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("new") !== "1") return;
    router.replace(LIST);
    const t = setTimeout(() => setOpen(true), 0);
    return () => clearTimeout(t);
  }, [router]);

  const weddings = list.data?.weddings ?? [];
  // 결혼식 지우기(2026-12-09 대표님): 14일 자동 삭제를 기다리지 않고 바로. 되돌릴 수 없어 한 번 더 물음
  const [ask, confirmEl] = useConfirm();
  async function remove(w: Wedding) {
    const ok = await ask({
      title: `'${w.title}' 결혼식을 지울까요?`,
      body: "올린 사진, 보정 값, 만든 다운로드 파일, 신랑·신부 링크가 모두 지워져요. 되돌릴 수 없어요.",
      ok: "지우기", cancel: "그대로 두기", danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteWedding(w.id);
      qc.setQueryData<{ weddings: Wedding[] }>(["weddings"], (old) => old && { ...old, weddings: old.weddings.filter((x) => x.id !== w.id) });
      void qc.invalidateQueries({ queryKey: ["weddings"] });
      toast(`'${w.title}' 결혼식을 지웠어요`);
    } catch (x) { toast.error(x instanceof ApiError ? x.message : "지우지 못했어요"); }
  }
  const loading = list.isLoading || me.isLoading;
  const free = (me.data?.user.free_weddings_left ?? 0) > 0;
  return (
    <OuterShell active="weddings">
      {confirmEl}
      <div className="flex flex-wrap items-end justify-between gap-6 pt-12">
        <div>
          <h1 className="text-[34px] font-bold leading-tight tracking-[-0.03em] sm:text-[40px]">내 결혼식</h1>
          <p className="mt-2 text-[16px] text-text-2">{weddings.length > 0 || loading ? "이어서 보정하거나, 끝난 결혼식을 다운로드하세요." : "결혼식 한 건씩 사진을 올려 톤과 밝기를 맞춰요."}</p>
        </div>
        {weddings.length > 0 && <Button className="h-11 rounded-xl px-5 text-[15px]" onClick={newWedding}>+ 새 결혼식</Button>}
      </div>
      {free && (
        <div className="mt-7 flex items-center gap-3 rounded-[14px] bg-raised px-[18px] py-3.5 text-[14px] text-text-2">
          <Gift aria-hidden className="size-[18px] shrink-0 text-text" />
          <span><b className="font-semibold text-text">{COPY.trial}</b>{weddings.length > 0 && <> {COPY.noPay}</>}</span>
        </div>
      )}

      {loading ? (
        <div className="py-16 text-sm text-text-3">불러오는 중…</div>
      ) : list.isError ? (
        <div className="mt-7 rounded-[18px] bg-panel p-8 shadow-card">
          <p className="text-[15px]">내 결혼식을 불러오지 못했어요.</p>
          <Button variant="outline" className="mt-4" onClick={() => list.refetch()}>다시 시도</Button>
        </div>
      ) : weddings.length === 0 ? (
        <div className="mt-7 grid items-center gap-10 rounded-[18px] bg-panel p-8 shadow-card sm:p-10 md:grid-cols-[1fr_280px]">
          <div>
            <p className="text-[26px] font-bold leading-snug tracking-[-0.02em]">첫 결혼식을 만들어 볼까요?</p>
            <p className="mt-3 max-w-md text-[15px] text-text-2">
              이름을 정하고 촬영 폴더를 끌어다 놓으면 업로드가 시작돼요. {COPY.payWhen} {COPY.noPay}
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Button className="h-12 rounded-xl px-6 text-[15px]" onClick={newWedding}>새 결혼식 만들기</Button>
              <Link href="/guide" className="text-[14px] text-text-2 underline underline-offset-4 hover:text-text">사용 설명서 먼저 보기</Link>
            </div>
          </div>
          <BrandImg name="empty-first.jpg" alt="" className="mx-auto hidden aspect-[4/3] w-full max-w-[280px] rounded-[14px] md:block" />
        </div>
      ) : (
        <ul className="mt-7 overflow-hidden rounded-[18px] bg-panel shadow-card">{weddings.map((w) => <Row key={w.id} w={w} onDelete={() => remove(w)} />)}</ul>
      )}
      <div className="mt-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 text-[13px] text-text-3">
        <p>올린 사진과 결과는 만든 날부터 14일 뒤 자동으로 지워져요. {COPY.noTraining}</p>
        <Link href="/about" className="shrink-0 underline underline-offset-4 hover:text-text">한톤 소개</Link>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="rounded-2xl p-7 sm:max-w-md">
          <form onSubmit={create}>
            <DialogHeader>
              <DialogTitle className="text-[20px] font-bold tracking-[-0.02em]">새 결혼식</DialogTitle>
              <DialogDescription>알아보기 쉬운 이름이면 돼요. 예: 11/22 김OO·이OO 본식</DialogDescription>
            </DialogHeader>
            <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="결혼식 이름" className="mt-5 h-12 rounded-xl px-4 text-md" maxLength={80} />
            {err && <p role="alert" className="mt-2 text-sm text-danger-fg">{err}</p>}
            <DialogFooter className="mt-6">
              <Button type="button" variant="ghost" className="h-10" onClick={() => setOpen(false)}>취소</Button>
              <Button type="submit" disabled={busy} className="h-11 rounded-xl px-5">{busy ? "만드는 중…" : "만들고 사진 올리기"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </OuterShell>
  );
}

const ACTION: Record<Wedding["stage"], [string, boolean] | null> = {
  uploading: ["이어서 올리기", false], analyzing: ["진행 보기", false], analyze_failed: ["다시 시도", false], editing: ["이어서 하기", true],
  learning: ["이어서 하기", true], exporting: ["진행 보기", false], exported: ["다운로드", true], link_only: ["신랑·신부 링크", false], deleting: null,
};

function Row({ w, onDelete }: { w: Wedding; onDelete: () => void }) {
  const linkOnly = w.stage === "link_only";
  const days = fmt.daysLeft(linkOnly && w.share_until ? w.share_until : w.delete_at);
  const running = w.job && ["queued", "running"].includes(w.job.state);
  // 신랑·신부 링크를 만든 결혼식: 상태 줄에 셀렉 현황, 줄 끝에 '셀렉 현황' 버튼을 따로(2026-12-09 대표님).
  // 줄 자체와 '다운로드' 버튼은 예전처럼 작업하던 화면(다운로드)으로. 다시 만드는 중이면 그 진행을 먼저
  const cs = coupleOf(w);
  const cline = running ? null : coupleLine(cs);
  const action = ACTION[w.stage];
  const n = w.progress?.photos ?? w.uploaded;
  const meta = w.stage === "uploading" && w.planned && w.uploaded !== null && w.uploaded < w.planned
    ? `${fmt.n(w.uploaded)} / ${fmt.n(w.planned)}장 올림`
    : `${n !== null && n !== undefined ? `${fmt.n(n)}장 · ` : ""}${fmt.date(w.created_at)} 만듦`;
  const sub = w.stage === "editing" && w.progress && w.progress.fix_total > 0 && w.progress.fix_done < w.progress.fix_total && w.progress.references_saved >= w.progress.zones
    ? `직접 맞추기 ${w.progress.fix_done} / ${w.progress.fix_total}장 · ` : "";
  return (
    <li className="flex items-center border-b border-line last:border-b-0">
      <Link href={stagePath(w)} className="group grid min-w-0 flex-1 grid-cols-[96px_1fr] items-center gap-x-4 gap-y-3 px-4 py-4 transition-colors hover:bg-hover/60 sm:grid-cols-[132px_1fr_220px_130px] sm:gap-6 sm:px-5 sm:py-[18px]">
        <Cover w={w} />
        <span className="min-w-0">
          <span className="block truncate text-[17px] font-semibold tracking-[-0.01em]">{w.title}</span>
          <span className="mt-1 block text-[13px] text-text-2 tnum">{meta}</span>
        </span>
        <span className="col-span-2 min-w-0 sm:col-span-1">
          <StageLine w={running ? w : { ...w, job: null }} override={cline ? { text: cline, tone: coupleTone(cs) } : undefined} />
          <span className={cn("mt-1 block text-[12px] tnum", days <= 3 ? "text-warn-fg" : "text-text-3")}>{sub}{linkOnly ? `링크 ${days}일 뒤 닫혀요` : `${days}일 뒤 지워져요`}</span>
        </span>
        {action && (
          <span className={cn("col-span-2 inline-flex h-9 items-center justify-center rounded-[10px] px-4 text-[14px] font-medium sm:col-span-1 sm:justify-self-end",
            action[1] ? "bg-primary text-primary-foreground group-hover:bg-primary/85" : "bg-raised text-text group-hover:bg-hover")}>
            {w.stage === "exported" && <Download className="mr-1.5 size-4" aria-hidden />}{action[0]}</span>
        )}
      </Link>
      {cline && (
        <Link href={`/w/${w.id}/couple`}
          className="ml-1 inline-flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-[10px] bg-raised px-3 text-[14px] sm:px-4 font-medium text-text hover:bg-hover" aria-label="셀렉 현황" title="셀렉 현황"><Heart className="size-4 sm:mr-1.5" aria-hidden /><span className="hidden sm:inline">셀렉 현황</span></Link>
      )}
      {/* 줄 끝 더보기: 지우기. 분석·적용·파일 만들기 중에는 끝난 뒤에(지우는 작업과 겹치지 않게) */}
      <DropdownMenu>
        <DropdownMenuTrigger aria-label={`${w.title} 더보기`}
          className="mr-2 grid size-8 shrink-0 place-items-center rounded-md text-text-3 hover:bg-hover hover:text-text sm:mr-3">
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          <DropdownMenuItem variant="destructive" disabled={!!running || w.stage === "deleting"} onClick={onDelete}>
            {running ? "작업이 끝나면 지울 수 있어요" : "결혼식 지우기"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

/** 줄 앞 사진 3장: 장면별 기준 사진(분석이 끝난 뒤). 그 전에는 빈 칸 */
function Cover({ w }: { w: Wedding }) {
  const ready = !["uploading", "analyzing", "analyze_failed", "link_only", "deleting"].includes(w.stage);
  const zq = useQuery({ queryKey: ["zones", w.id], queryFn: () => api.zones(w.id), enabled: ready, staleTime: 5 * 60_000, retry: false });
  const refs = (zq.data ?? []).slice(0, 3).map((z) => z.ref);
  return (
    <span aria-hidden className="grid h-16 w-24 grid-cols-[2fr_1fr] grid-rows-2 gap-0.5 overflow-hidden rounded-[10px] sm:h-[88px] sm:w-[132px]">
      {[0, 1, 2].map((k) => (
        <span key={k} className={cn("bg-raised", k === 0 && "row-span-2")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {refs[k] !== undefined && <img src={renderUrl(w.id, refs[k], { mode: "ref", edge: k === 0 ? 300 : 160 })} alt="" className="size-full object-cover" loading="lazy" />}
        </span>
      ))}
    </span>
  );
}
