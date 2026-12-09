"use client";
// 여러 화면에서 쓰는 작은 부품. DESIGN.md 7절 · 2026-11-23 개편: 장식 빼기(알약 배지·깜빡이는 점·네모 로고 없음)
import { cn } from "cn";
import { useState } from "react";
import { CircleHelp, type LucideIcon } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { stageLine, type StageInput, type StageTone } from "@/lib/stage";

/** 로고: 겹친 두 반지 + "한톤"(Pretendard 700, 16px). 2026-12-08 개편 */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-text", className)}>
      <svg viewBox="0 0 24 24" fill="none" aria-hidden className="size-[22px]">
        <circle cx="9" cy="12" r="6.2" stroke="currentColor" strokeWidth="1.6" />
        <circle cx="15" cy="12" r="6.2" stroke="currentColor" strokeWidth="1.6" />
      </svg>
      <span className="text-[16px] font-bold tracking-[-0.01em]">한톤</span>
    </span>
  );
}

/** 진행 막대: 둥근 6px */
export function Bar({ value, className }: { value: number; className?: string }) {
  const v = Math.max(0, Math.min(1, value));
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)}
      className={cn("h-1.5 w-full overflow-hidden rounded-full bg-raised", className)}>
      <div className="h-full rounded-full bg-text transition-[width] duration-300 ease-out" style={{ width: `${v * 100}%` }} />
    </div>
  );
}

const DOT: Record<StageTone, string> = {
  good: "bg-success-fg", busy: "bg-text-2", warn: "bg-warn-fg", bad: "bg-danger-fg", idle: "bg-line-strong",
};

/** 결혼식 단계 한 줄: 색 점 + 글자 + (진행 중이면) 가는 막대. 문구는 lib/stage.ts */
/** override: 단계 대신 보일 문구(목록의 신랑·신부 현황, lib/couple.ts) */
export function StageLine({ w, className, override }: { w: StageInput; className?: string; override?: { text: string; tone: StageTone; progress?: number } }) {
  const { text, tone, progress } = override ?? stageLine(w);
  return (
    <span className={cn("inline-flex min-w-0 flex-col gap-1.5", className)}>
      <span className={cn("inline-flex items-center gap-2 text-[13px] tnum", tone === "bad" ? "text-danger-fg" : "text-text-2")}>
        <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", DOT[tone], tone === "busy" && "animate-pulse")} />
        {text}
      </span>
      {progress !== undefined && <Bar value={progress} className="h-1 w-28" />}
    </span>
  );
}

const BADGE = { ref: "기준", fixed: "맞춤", shaky: "흔들림?", dark: "어두움?", kept: "살림", excluded: "제외됨" } as const;

/** 사진 위 작은 표시. 사진 위라 모드와 상관없이 읽히게 반투명 바탕 */
export function PhotoBadge({ kind, className }: { kind: keyof typeof BADGE; className?: string }) {
  return (
    <span className={cn("inline-flex h-[18px] items-center rounded-[4px] px-1.5 text-[10.5px] font-semibold leading-none backdrop-blur-sm",
      "bg-white/90 text-neutral-900 dark:bg-black/65 dark:text-white", (kind === "shaky" || kind === "dark") && "text-warn-fg dark:text-warn-fg", kind === "kept" && "text-success-fg dark:text-success-fg", className)}>
      {BADGE[kind]}
    </span>
  );
}

/** 둥근 세그먼트(라디오 묶음) */
export function Segmented<T extends string>({ value, options, onChange, ariaLabel, className }: {
  value: T; options: { value: T; label: React.ReactNode }[]; onChange: (v: T) => void; ariaLabel: string; className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={cn("inline-flex rounded-lg bg-raised p-0.5", className)}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.value)}
            className={cn("h-7 rounded-md px-3 text-[13px] font-medium transition-colors",
              on ? "bg-panel text-text shadow-sm" : "text-text-2 hover:text-text")}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** 브랜드 사진(public/brand). 아직 없으면 같은 칸을 옅은 바탕으로 */
export function BrandImg({ name, alt, className, style }: { name: string; alt: string; className?: string; style?: React.CSSProperties }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <div role="img" aria-label={alt} className={cn("bg-raised", className)} />;
  // 서버 그림에서 이미 실패한 경우(하이드레이션 전에 onError가 지나감)도 잡음
  const check = (el: HTMLImageElement | null) => { if (el && el.complete && el.naturalWidth === 0) setFailed(true); };
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={check} src={`/brand/${name}`} alt={alt} className={cn("object-cover", className)} style={style} onError={() => setFailed(true)} />;
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-sm bg-raised px-1 font-sans text-[11px] font-medium text-text-2">{children}</kbd>;
}

/** 목록을 못 불러왔을 때: 이유 한 줄 + 다시 시도(빈 화면으로 두지 않음, 2026-11-23) */
export function LoadError({ message, onRetry, children }: { message?: string; onRetry: () => void; children?: React.ReactNode }) {
  return (
    <div role="alert" className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="text-md text-text">{message || "불러오지 못했어요. 잠시 뒤 다시 시도해 주세요."}</p>
      <div className="flex items-center gap-4">
        <button className="h-10 rounded-xl bg-raised px-4 text-sm font-medium text-text hover:bg-line" onClick={onRetry}>다시 시도</button>
        {children}
      </div>
    </div>
  );
}

/** 패널 안 작은 제목(작업 화면) */
export function PanelLabel({ children, className, icon: I }: { children: React.ReactNode; className?: string; icon?: LucideIcon }) {
  // 아이콘: 한눈에 무슨 칸인지(2026-12-09 대표님)
  return <h2 className={cn("flex items-center gap-1.5 text-xs font-semibold tracking-[0.02em] text-text-3", className)}>{I && <I className="size-3.5 shrink-0" aria-hidden />}{children}</h2>;
}

/** 물음표 아이콘에 마우스를 올리거나 포커스하면 설명이 뜸(2026-12-09: 설명 글이 패널 자리를 차지하지 않게).
 *  버튼 안에 넣을 때는 focusable={false} — 버튼 안 버튼이 되지 않게 하고, 누르면 버튼이 눌리지 않게 막음. */
export function HelpTip({ label, children, focusable = true }: { label: string; children: React.ReactNode; focusable?: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger render={
        <span role="img" aria-label={`${label} 설명`} tabIndex={focusable ? 0 : -1}
          onClick={(e) => { e.stopPropagation(); e.preventDefault(); }}
          className="inline-grid size-4 shrink-0 cursor-help place-items-center rounded-full text-text-3 hover:text-text focus-visible:text-text">
          <CircleHelp className="size-3.5" />
        </span>
      } />
      <TooltipContent side="top" className="block max-w-64 text-left leading-relaxed">{children}</TooltipContent>
    </Tooltip>
  );
}
