// 로고 표시와 사진 분석 화면의 사진 타일. 2026-12-08: 그린 타일·액자 그림을 실사로 바꿈
// (사진: public/brand/process/p01~p12.jpg, 원본 '사진 자리/process'. 얼굴이 보이지 않는 소품·뒷모습 장면만)
import { useId } from "react";
import { cn } from "cn";
import { BrandImg } from "@/components/app/bits";

/** 로고 표시: 겹친 두 반지, 겹친 자리에 하나로 맞춰진 톤 */
export function LogoMark({ size = 26, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className={className}>
      <defs>
        <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="oklch(86% 0.06 60)" />
          <stop offset="1" stopColor="oklch(72% 0.08 20)" />
        </linearGradient>
        <clipPath id={`c${id}`}><circle cx="12" cy="16" r="8.2" /></clipPath>
      </defs>
      <circle cx="20" cy="16" r="8.2" fill={`url(#g${id})`} clipPath={`url(#c${id})`} />
      <circle cx="12" cy="16" r="8.2" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="20" cy="16" r="8.2" fill="none" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

// 타일마다 '찍은 그대로'의 어긋난 빛: [색(따뜻/차가움/초록), 세기 0~1, 밝기 차이]. 맞춘 뒤에는 모두 0
const WARM = "oklch(0.72 0.17 60)", COOL = "oklch(0.66 0.13 245)", GREEN = "oklch(0.7 0.14 145)";
const SHIFT: [string, number, number][] = [
  [WARM, 0.55, 0.08], [COOL, 0.6, -0.14], [WARM, 0.25, -0.05], [GREEN, 0.4, 0.02], [COOL, 0.35, -0.2], [WARM, 0.7, 0.12],
  [COOL, 0.5, 0.06], [GREEN, 0.3, -0.12], [WARM, 0.45, -0.18], [COOL, 0.65, 0.1], [WARM, 0.35, 0.16], [GREEN, 0.45, -0.06],
];
const PHOTOS = 12;

/** 사진 타일 묶음. t=0 찍은 그대로(색·밝기 제각각), t=1 같은 톤. progress로 한 장씩 차례대로 맞춰짐 */
export function ToneTiles({ cols = 4, rows = 3, t, progress, className, label }: {
  cols?: number; rows?: number; t?: number; progress?: number; className?: string; label?: string;
}) {
  const n = cols * rows;
  return (
    <div className={cn("grid gap-1.5", className)} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
      role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {Array.from({ length: n }, (_, i) => {
        const tt = t ?? Math.max(0, Math.min(1, (progress ?? 0) * (n + 3) - i));   // 진행률에 따라 한 장씩
        const [color, k, ev] = SHIFT[i % SHIFT.length];
        const off = 1 - tt;
        return (
          <div key={i} className="relative aspect-[3/2] overflow-hidden rounded-[6px] bg-raised">
            <BrandImg name={`process/p${String((i % PHOTOS) + 1).padStart(2, "0")}.jpg`} alt="" className="size-full transition-[filter] duration-700"
              // 밝기 차이는 사진에, 색 틀어짐은 위에 덮는 색(soft-light)으로
              style={{ filter: `brightness(${1 + ev * off}) saturate(${1 - 0.15 * k * off})` }} />
            <span aria-hidden className="absolute inset-0 mix-blend-soft-light transition-opacity duration-700" style={{ background: color, opacity: k * off }} />
          </div>
        );
      })}
    </div>
  );
}
