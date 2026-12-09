"use client";
// 촬영 정보 한 줄 "ISO 1600 · 35mm · f/2 · 1/160"(설계 §10: 촬영 정보는 서버 API).
// 2026-12-09 대표님 요청: 오른쪽 패널 맨 위 → 사진 바로 아래 가운데 작게(PhotoStage caption). 히스토그램은 같은 날 뺌.
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { api } from "@/lib/api";

/** 값이 없으면 아무것도 안 그림. 사진 뒤 바탕 위에 놓이므로 글씨색은 on-canvas */
export function PhotoInfo({ id, name, className }: { id: string; name: string | null; className?: string }) {
  const exif = useQuery({ queryKey: ["exif", id, name], queryFn: () => api.exif(id, name!), enabled: !!name, staleTime: Infinity, retry: false });
  const e = exif.data;
  const parts = e ? [e.iso && `ISO ${e.iso}`, e.focal && `${e.focal}mm`, e.fnumber && `f/${e.fnumber}`, e.shutter].filter(Boolean) : [];
  if (parts.length === 0) return null;
  return <p className={cn("text-[11px] text-on-canvas-2 tnum", className)}>{parts.join(" · ")}</p>;
}
