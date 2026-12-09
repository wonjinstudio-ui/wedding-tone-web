"use client";
// 버려질 장면(2026-12-09, docs/superpowers/specs/2026-12-09-discard-scene-design.md): 엔진이 장면 나누기 때 뺀 사진
// (조명이 안 터진 어두운 컷 — 흔들림 의심은 맞는 비율이 낮아 넣지 않음, 대표님 결정). 톤 작업 없이 다운로드에서 빠짐 → 멀쩡하면 살림.
// 기준 사진 화면 장면 목록 맨 아래에서 열림. ←→ 사진 옮기기 · Enter 살리기 · X 버리기 · Z 확대
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Image as ImageIcon } from "lucide-react";
import { toast } from "sonner";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { PhotoStage, isTyping } from "@/components/app/photo-stage";
import { Kbd, PanelLabel, PhotoBadge } from "@/components/app/bits";
import { PhotoInfo } from "@/components/app/photo-info";
import { api, ApiError, renderUrl, type Discard } from "@/lib/api";

const REASON = { blur: "흔들림·초점 의심", dark: "조명이 안 터져 어두움" } as const;

export function useDiscards(id: string) {
  return useQuery({ queryKey: ["discards", id], queryFn: () => api.discards(id) });
}

/** 기준 사진 화면의 가운데·오른쪽·아래 줄·도구 막대를 '버려질 장면'으로 바꿔 줌 */
export function useDiscardView(id: string, active: boolean) {
  const qc = useQueryClient();
  const q = useDiscards(id);
  const items = useMemo(() => q.data?.items ?? [], [q.data]);
  const [iRaw, setI] = useState(0);
  const i = Math.min(iRaw, Math.max(items.length - 1, 0));
  const it: Discard | undefined = items[i];
  const kept = items.filter((x) => x.decision === "keep").length;

  async function decide(x: Discard, d: "keep" | "drop") {
    if (x.decision === d) return;
    qc.setQueryData(["discards", id], { items: items.map((y) => (y.id === x.id ? { ...y, decision: d } : y)) });
    try {
      await api.decide(id, x.id, d);
      qc.invalidateQueries({ queryKey: ["photos", id] });
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "저장하지 못했어요");
      qc.invalidateQueries({ queryKey: ["discards", id] });
    }
  }

  useEffect(() => {
    if (!active) return;
    const h = (e: KeyboardEvent) => {
      if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey || !it) return;
      if (e.code === "ArrowLeft" || e.code === "ArrowRight") {
        e.preventDefault(); e.stopPropagation();
        setI(Math.max(0, Math.min(items.length - 1, i + (e.code === "ArrowRight" ? 1 : -1))));
      } else if (e.code === "Enter" || e.code === "KeyX") {
        e.preventDefault(); e.stopPropagation();
        decide(it, e.code === "Enter" ? "keep" : "drop");
        if (i < items.length - 1) setI(i + 1);
      }
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  });

  const toolbar = (
    <>
      <span className="font-medium text-text">버려질 장면</span>
      <span className="flex-1" />
      <span className="flex items-center gap-1.5 text-text-3"><Kbd>←</Kbd><Kbd>→</Kbd> 사진 · <Kbd>Enter</Kbd> 살리기 · <Kbd>X</Kbd> 버리기 · <Kbd>Z</Kbd> 확대</span>
    </>
  );

  const center = it ? (
    <PhotoStage src={renderUrl(id, it.id, { mode: "before", edge: 1600 })} label="버려질 사진"
      badge={it.decision === "keep" ? <PhotoBadge kind="kept" /> : undefined}
      caption={<PhotoInfo id={id} name={it.name} />} />
  ) : (
    <div className="grid h-full place-items-center text-[13px] text-on-canvas-2">
      {q.isLoading ? "불러오는 중…" : "버릴 사진이 없어요."}
    </div>
  );

  const right = (
    <div className="flex h-full flex-col">
      <div className="flex-1 space-y-4 overflow-y-auto p-4 text-[13px] text-text-2">
        <p>앞뒤 사진보다 훨씬 어두운, 조명이 안 터진 것 같은 사진을 모았어요. 이 사진들은 <b className="text-text">톤 작업을 하지 않고 다운로드에서 빠져요.</b></p>
        <p className="text-text-3">일부러 어둡게 찍은 사진이면 <b className="text-text-2">살리기</b>를 누르세요. 원래 장면의 톤으로 맞춰져 다운로드에 들어가요.</p>
        {it && (
          <section>
            <PanelLabel icon={ImageIcon}>이 사진</PanelLabel>
            <p className="mt-1.5 text-text">{REASON[it.reason]}</p>
            <p className="text-[12px] text-text-3">{it.zone !== null ? `살리면 장면 ${it.zone + 1}의 톤으로` : ""}</p>
          </section>
        )}
        <p className="text-[12px] text-text-3 tnum">{items.length}장 중 {kept}장 살림</p>
      </div>
      <div className="space-y-2 border-t border-line p-4">
        <Button className="h-10 w-full text-[14px]" disabled={!it || it.decision === "keep"} onClick={() => it && decide(it, "keep")}>
          {it?.decision === "keep" ? "✓ 살렸어요" : "살리기"} <span className="ml-1"><Kbd>Enter</Kbd></span>
        </Button>
        <Button variant="ghost" className="h-8 w-full text-text-2" disabled={!it || it.decision === "drop"} onClick={() => it && decide(it, "drop")}>
          다시 버리기 <span className="ml-1"><Kbd>X</Kbd></span>
        </Button>
      </div>
    </div>
  );

  const strip = (
    <div className="flex h-[82px] items-center gap-1.5 overflow-x-auto px-3" aria-label="버려질 사진">
      {items.map((x, k) => (
        <button key={x.id} onClick={() => setI(k)} aria-current={k === i}
          aria-label={`${x.name ?? x.id} · ${REASON[x.reason]}${x.decision === "keep" ? " · 살림" : ""}`}
          className={cn("relative h-[66px] w-[99px] shrink-0 overflow-hidden rounded-[4px] bg-canvas outline-offset-1", k === i && "outline outline-2 outline-text")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={renderUrl(id, x.id, { mode: "before", edge: 320 })} alt="" loading="lazy"
            className={cn("h-full w-full object-cover", x.decision !== "keep" && "opacity-60")} />
          <span className="absolute left-1 top-1">{x.decision === "keep" ? <PhotoBadge kind="kept" /> : <PhotoBadge kind={x.reason === "blur" ? "shaky" : "dark"} />}</span>
        </button>
      ))}
    </div>
  );

  const status = <span>버려질 장면 · {items.length}장 · {kept}장 살림</span>;
  return { count: items.length, dropped: items.length - kept, toolbar, center, right, strip, status };
}
