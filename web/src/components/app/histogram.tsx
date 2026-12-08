"use client";
// 오른쪽 패널 맨 위: 히스토그램 + 촬영 정보 한 줄(2026-12-08 개편, 설계 §10: 히스토그램은 브라우저에서 그림, 촬영 정보는 서버 API)
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";

const BINS = 128;
type Hist = { r: number[]; g: number[]; b: number[]; y: number[] };

/** 보이는 그림을 256px로 줄여 R·G·B·밝기 분포 계산. 못 읽으면(다른 출처 등) null */
function compute(img: HTMLImageElement): Hist | null {
  const w = 256, h = Math.max(1, Math.round((img.naturalHeight / img.naturalWidth) * 256));
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);
  let d: Uint8ClampedArray;
  try { d = ctx.getImageData(0, 0, w, h).data; } catch { return null; }
  const out: Hist = { r: Array(BINS).fill(0), g: Array(BINS).fill(0), b: Array(BINS).fill(0), y: Array(BINS).fill(0) };
  const k = BINS / 256;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    out.r[(r * k) | 0]++; out.g[(g * k) | 0]++; out.b[(b * k) | 0]++;
    out.y[((0.2126 * r + 0.7152 * g + 0.0722 * b) * k) | 0]++;
  }
  return out;
}

function path(v: number[], max: number) {
  const pts = v.map((n, i) => `${(i / (BINS - 1)) * 100},${100 - Math.min(1, n / max) * 100}`);
  return `M0,100 L${pts.join(" L")} L100,100 Z`;
}

export function Histogram({ src }: { src: string | null }) {
  const [hist, setHist] = useState<{ src: string; h: Hist | null } | null>(null);
  useEffect(() => {
    if (!src) return;
    let alive = true;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => { if (alive) setHist({ src, h: compute(img) }); };
    img.onerror = () => { if (alive) setHist({ src, h: null }); };
    img.src = src;
    return () => { alive = false; };
  }, [src]);
  const h = src && hist?.src === src ? hist.h : null;
  // 맨 끝 칸(완전 검정·완전 흰색)이 튀면 나머지가 납작해지므로 끝 두 칸은 빼고 최대값을 잡음
  const max = h ? Math.max(1, ...[h.r, h.g, h.b, h.y].flatMap((a) => a.slice(1, -1))) : 1;
  return (
    <div className="h-[92px] overflow-hidden rounded-md bg-bg" role="img" aria-label="히스토그램">
      {h && (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="size-full">
          <path d={path(h.y, max)} className="fill-text/15" />
          <path d={path(h.r, max)} fill="rgb(255 69 58 / 0.42)" />
          <path d={path(h.g, max)} fill="rgb(48 209 88 / 0.38)" />
          <path d={path(h.b, max)} fill="rgb(10 132 255 / 0.42)" />
        </svg>
      )}
    </div>
  );
}

/** 히스토그램 + "ISO 1600 · 35mm · f/2 · 1/160" (값이 없으면 그 줄을 숨김) */
export function PhotoInfo({ id, name, src }: { id: string; name: string | null; src: string | null }) {
  const exif = useQuery({ queryKey: ["exif", id, name], queryFn: () => api.exif(id, name!), enabled: !!name, staleTime: Infinity, retry: false });
  const e = exif.data;
  const parts = e ? [e.iso && `ISO ${e.iso}`, e.focal && `${e.focal}mm`, e.fnumber && `f/${e.fnumber}`, e.shutter].filter(Boolean) : [];
  return (
    <div className="space-y-2">
      <Histogram src={src} />
      {parts.length > 0 && <p className="text-center text-[11.5px] text-text-3 tnum">{parts.join(" · ")}</p>}
    </div>
  );
}
