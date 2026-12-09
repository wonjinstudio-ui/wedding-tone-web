"use client";
// 작업 화면 공통 틀(2026-12-08 개편, 설계 3-3 — 라이트룸식): 위 막대 52px — 로고·결혼식 이름·장수 │ 단계 세그먼트 │ 단축키·사진 뒤 바탕·화면 모드·[다음 →]
// WorkLayout: 왼쪽 264 · 가운데(도구줄 44 + 사진, bg-canvas) · 오른쪽 300 · 아래 필름스트립 · 상태 줄 30. DESIGN.md 6절
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { createContext, useContext, useState } from "react";
import { createPortal } from "react-dom";
import { useHotkeys } from "react-hotkeys-hook";
import { Check, Crosshair, Download, LayoutGrid, SlidersHorizontal, Upload } from "lucide-react";
import { cn } from "cn";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Kbd, LoadError, Logo } from "./bits";
import { ThemeToggle } from "./theme";
import { FeedbackButton } from "./feedback";
import { FEATURES, fmt, type Wedding } from "@/lib/api";
import { LIST } from "@/lib/entry";
import { usePrefs, useWedding, type Canvas } from "@/lib/hooks";

export const STEPS = [
  { key: "upload", label: "업로드", match: ["upload", "processing"], icon: Upload },
  { key: "reference", label: "기준 사진", match: ["reference"], icon: Crosshair },
  { key: "fixes", label: "직접 맞추기", match: ["fixes"], icon: SlidersHorizontal },
  { key: "review", label: "전체 확인", match: ["review", "select"], icon: LayoutGrid },
  { key: "download", label: "다운로드", match: ["download"], icon: Download },
] as const;
type StepKey = (typeof STEPS)[number]["key"];

const CANVAS: { key: Canvas; label: string; swatch: string }[] = [
  { key: "auto", label: "자동 (화면 모드에 맞춤)", swatch: "linear-gradient(135deg, oklch(92% 0 0) 50%, oklch(27% 0 0) 50%)" },
  { key: "dark", label: "어두운 회색", swatch: "oklch(27% 0 0)" },
  { key: "mid", label: "중간 회색 (색 판단에 권장)", swatch: "oklch(56.5% 0 0)" },
  { key: "light", label: "밝은 회색", swatch: "oklch(92% 0 0)" },
];

export const SHORTCUTS: { group: string; items: [string[], string][] }[] = [
  { group: "어디서나", items: [[["?"], "단축키 표"], [["Space"], "누르는 동안 원본 보기"], [["Z"], "100% 확대"], [["["], "왼쪽 패널 접기"], [["]"], "오른쪽 패널 접기"]] },
  ...(FEATURES.blurSuspects ? [{ group: "흔들린 것 같은 사진 보기 (전체 확인에서)", items: [[["X"], "제외"], [["Enter"], "남기기"], [["Backspace"], "이전 사진"]] as [string[], string][] }] : []),
  { group: "기준 사진", items: [[["↑", "↓"], "조정할 슬라이더 고르기"], [["←", "→"], "고른 슬라이더 값 바꾸기"], [["Shift", "←", "→"], "5배씩 바꾸기"], [["A"], "자동 값 넣기(작가님 평소 손)"], [["W"], "화이트 밸런스 찍기(누른 곳을 흰색으로)"], [["Enter"], "버려질 장면: 살리기"], [["X"], "버려질 장면: 다시 버리기"], [["⌘ / Ctrl", "Z"], "되돌리기 (Shift 더하면 다시 하기)"]] },
  { group: "직접 맞추기", items: [[["↑", "↓"], "밝기 ±1/6스톱"], [["←", "→"], "색온도 (→ 따뜻하게)"], [[",", "."], "틴트 초록 / 마젠타"],
    [["Shift"], "누른 채 위 키 → 3배씩"], [["0"], "이 사진 처음 값으로"], [["Enter"], "저장하고 다음"], [["Backspace"], "이전 사진"], [["X"], "이 사진 제외"], [["⌘ / Ctrl", "Z"], "되돌리기"]] },
  { group: "전체 확인", items: [[["←", "→", "↑", "↓"], "사진 이동"], [["Enter"], "한 장 크게 보기"], [["Esc"], "격자로 돌아가기"], [["X"], "제외 / 다시 넣기"], [["O"], "원본 보기 켜고 끄기"]] },
];

/** 단계가 끝났는지(지난 단계에 초록 체크) */
function doneOf(w: Wedding | undefined): Record<StepKey, boolean> {
  const p = w?.progress;
  const prepared = !!w && !["uploading", "analyzing", "analyze_failed"].includes(w.stage);
  const refs = !!p && p.zones > 0 && p.references_saved >= p.zones;
  return {
    upload: prepared, reference: refs, fixes: refs && !!p && p.fix_done >= p.fix_total,
    review: !!p?.learned, download: w?.stage === "exported",
  };
}

/** 다운로드 화면(바깥 화면) 위에 작은 단계 줄 — 작업 화면에서 넘어와도 흐름이 이어져 보이게(2026-12-08 사용성 시험) */
export function StepTrail({ id, wedding }: { id: string; wedding: Wedding | undefined }) {
  const done = doneOf(wedding);
  return (
    <nav aria-label="단계" className="flex flex-wrap items-center gap-x-1 gap-y-1 text-[13px]">
      {STEPS.map((s, i) => {
        const last = s.key === "download";
        const inner = (
          <>
            {done[s.key] && !last ? <Check aria-label="끝남" className="size-3.5 text-success-fg" strokeWidth={3} /> : <s.icon className="size-3.5 text-text-3" aria-hidden />}
            {s.label}
          </>
        );
        return (
          <span key={s.key} className="flex items-center gap-1">
            {i > 0 && <span aria-hidden className="px-1 text-text-3">›</span>}
            {last
              ? <span aria-current="step" className="flex items-center gap-1 font-semibold text-text">{inner}</span>
              : <Link href={`/w/${id}/${s.key === "upload" ? "processing" : s.key}`} className="flex items-center gap-1 rounded px-1 text-text-2 hover:bg-hover hover:text-text">{inner}</Link>}
          </span>
        );
      })}
    </nav>
  );
}

const NextSlot = createContext<HTMLElement | null>(null);

/** 각 화면이 위 막대 오른쪽 끝에 주 버튼("다음: 다운로드 →" 등)을 넣을 때 */
export function WorkNext({ children }: { children: React.ReactNode }) {
  const el = useContext(NextSlot);
  return el ? createPortal(children, el) : null;
}

export function WorkShell({ children }: { children: React.ReactNode }) {
  const { id } = useParams<{ id: string }>();
  const path = usePathname();
  const w = useWedding(id);
  const wedding = w.data?.wedding;
  const { canvas, set } = usePrefs();
  const [help, setHelp] = useState(false);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useHotkeys("shift+slash", () => setHelp((v) => !v));
  const seg = path.split("/").pop() ?? "";
  const current = STEPS.findIndex((s) => (s.match as readonly string[]).includes(seg));
  // 이동할 수 있는 단계: 분석 전에는 업로드만, 분석이 끝나면 모든 단계(앞뒤로 자유롭게)
  const stage = wedding?.stage;
  const prepared = !!stage && !["uploading", "analyzing", "analyze_failed"].includes(stage);
  const reachable = (i: number) => i === 0 || prepared;
  const done = doneOf(wedding);
  const count = wedding?.progress?.photos ?? wedding?.uploaded ?? null;
  const job = wedding?.job;
  const analyzing = stage === "analyzing" && job && ["queued", "running"].includes(job.state);

  return (
    <div className="flex h-screen flex-col bg-bg text-text" data-canvas={canvas === "auto" ? undefined : canvas}>
      <header className="grid h-[52px] shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4 border-b border-line bg-panel px-4">
        <div className="flex min-w-0 items-center gap-3">
          <Link href={LIST} aria-label="내 결혼식으로" title="내 결혼식으로" className="shrink-0 rounded-md px-1 py-1 hover:bg-hover"><Logo /></Link>
          <span className="min-w-0 truncate text-[13px] text-text-2">
            {wedding?.title ?? ""}{count !== null && wedding ? <span className="tnum text-text-3"> · {fmt.n(count)}장</span> : null}
          </span>
        </div>

        <nav aria-label="단계" className="hidden items-center gap-0.5 rounded-[10px] border border-line bg-panel p-[3px] lg:flex">
          {STEPS.map((s, i) => {
            const on = i === current;
            const ok = done[s.key] && !on;
            const label = s.key === "upload" && analyzing ? `분석 ${Math.round((job?.progress ?? 0) * 100)}%` : s.label;
            const cls = cn("flex h-[30px] items-center gap-1.5 rounded-[7px] px-3.5 text-[13px] font-medium transition-colors",
              on ? "bg-hover text-text" : reachable(i) ? "text-text-2 hover:text-text" : "text-text-3");
            const inner = (
              <>
                {ok ? <span aria-label="끝남" className="grid size-3.5 place-items-center rounded-full bg-success-fg text-panel"><Check className="size-[9px]" strokeWidth={3.5} /></span>
                  : <s.icon className={cn("size-3.5", on ? "text-text" : "text-text-3")} aria-hidden />}
                <span className="tnum">{label}</span>
                {s.key === "fixes" && wedding?.progress && wedding.progress.fix_total > 0 && (
                  <span className="text-[11px] tnum text-text-3">{wedding.progress.fix_done}/{wedding.progress.fix_total}</span>
                )}
              </>
            );
            const href = s.key === "upload" ? `/w/${id}/${stage === "uploading" ? "upload" : "processing"}` : `/w/${id}/${s.key}`;
            return reachable(i) && !on
              ? <Link key={s.key} href={href} className={cls} title={`${s.label}(으)로 이동`}>{inner}</Link>
              : <span key={s.key} aria-current={on ? "step" : undefined} className={cls}>{inner}</span>;
          })}
        </nav>

        <div className="flex items-center justify-end gap-1">
          <button onClick={() => setHelp(true)} aria-label="단축키 표 (?)" className="hidden h-8 items-center gap-1.5 rounded-md px-2 text-xs text-text-2 hover:bg-hover hover:text-text xl:flex">
            단축키 <Kbd>?</Kbd>
          </button>
          <div className="hidden items-center lg:flex" role="radiogroup" aria-label="사진 뒤 바탕">
            {CANVAS.map((c) => (
              <Tooltip key={c.key}>
                <TooltipTrigger render={
                  <button role="radio" aria-checked={canvas === c.key} aria-label={`사진 뒤: ${c.label}`} onClick={() => set({ canvas: c.key })}
                    className="grid size-7 place-items-center rounded-md hover:bg-hover">
                    <span className={cn("size-3.5 rounded-[3px]", canvas === c.key ? "ring-1 ring-text ring-offset-2 ring-offset-panel" : "ring-1 ring-line-strong")} style={{ background: c.swatch }} />
                  </button>
                } />
                <TooltipContent>사진 뒤: {c.label}</TooltipContent>
              </Tooltip>
            ))}
          </div>
          <FeedbackButton weddingId={id} compact />
          <ThemeToggle />
          <div ref={setSlot} className="ml-1.5 flex items-center empty:hidden" />
        </div>
      </header>
      <NextSlot.Provider value={slot}>
        <div className="min-h-0 flex-1">{current >= 1 && current <= 4 && stage && !prepared ? <NotReady id={id} stage={stage} />
          : current >= 1 && current <= 4 && !stage ? (w.isError ? <LoadError onRetry={() => void w.refetch()} /> : null) : children}</div>
      </NextSlot.Provider>

      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent className="rounded-xl bg-panel text-text sm:max-w-2xl">
          <DialogHeader><DialogTitle>단축키</DialogTitle></DialogHeader>
          <div className="mt-2 grid gap-5 sm:grid-cols-2">
            {SHORTCUTS.map((g) => (
              <section key={g.group}>
                <h3 className="mb-2 border-b border-line pb-1.5 text-xs font-semibold text-text-3">{g.group}</h3>
                <ul className="space-y-1.5">
                  {g.items.map(([keys, label]) => (
                    <li key={label} className="flex items-center justify-between gap-3 text-sm">
                      <span className="text-text-2">{label}</span>
                      <span className="flex gap-1">{keys.map((k) => <Kbd key={k}>{k}</Kbd>)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <p className="mt-4 flex justify-between gap-4 text-xs text-text-3">
            한글 입력 상태에서도 동작해요.
            <Link href="/guide" target="_blank" className="text-text-2 underline underline-offset-4 hover:text-text">사용 설명서 →</Link>
          </p>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** 작업 화면 칸 나누기(설계 3-3). left·right는 [ ]로 접힘 */
export function WorkLayout({ left, toolbar, center, right, strip, status }: {
  left?: React.ReactNode; toolbar?: React.ReactNode; center: React.ReactNode; right?: React.ReactNode; strip?: React.ReactNode; status?: React.ReactNode;
}) {
  const { id } = useParams<{ id: string }>();
  const w = useWedding(id);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  useHotkeys("bracketleft", () => setLeftOpen((v) => !v), { enabled: !!left });
  useHotkeys("bracketright", () => setRightOpen((v) => !v), { enabled: !!right });
  const del = w.data?.wedding.delete_at;
  return (
    <div className="flex h-full flex-col">
      <div className="flex min-h-0 flex-1">
        {left && leftOpen && <aside aria-label="왼쪽 패널" className="w-[264px] shrink-0 overflow-y-auto border-r border-line bg-panel">{left}</aside>}
        <section className="flex min-w-0 flex-1 flex-col bg-canvas">
          {toolbar && <div className="flex h-11 shrink-0 items-center gap-3.5 border-b border-line bg-panel px-4 text-xs text-text-2">{toolbar}</div>}
          <div className="relative min-h-0 flex-1">{center}</div>
        </section>
        {right && rightOpen && <aside aria-label="오른쪽 패널" className="w-[300px] shrink-0 overflow-y-auto border-l border-line bg-panel">{right}</aside>}
      </div>
      {strip && <div className="shrink-0 border-t border-line bg-panel">{strip}</div>}
      <footer className="flex h-[30px] shrink-0 items-center gap-4 border-t border-line bg-panel px-4 text-[11.5px] text-text-3 tnum">
        <span className="flex min-w-0 items-center gap-4 truncate">{status}</span>
        <span className="flex-1" />
        {del && <span className="shrink-0">{new Date(del).toLocaleDateString("ko-KR", { month: "long", day: "numeric" })}에 사진이 자동으로 지워져요</span>}
      </footer>
    </div>
  );
}

/** 분석이 끝나기 전에 기준 사진~전체 확인 주소로 들어왔을 때(2026-11-24 페르소나 4차: '0 / 0' 빈 화면) */
function NotReady({ id, stage }: { id: string; stage: string }) {
  const where = stage === "uploading" ? { href: `/w/${id}/upload`, label: "업로드 화면으로", text: "사진을 다 올리고 분석을 시작하면 열려요." }
    : { href: `/w/${id}/processing`, label: "분석 화면으로", text: stage === "analyze_failed" ? "사진 분석에 실패했어요. 분석 화면에서 다시 시도해 주세요." : "사진을 분석하는 중이에요. 끝나면 열려요." };
  return (
    <div className="grid h-full place-items-center p-8 text-center">
      <div>
        <p className="text-lg font-semibold">아직 열 수 없는 단계예요</p>
        <p className="mt-2 text-sm text-text-2">{where.text}</p>
        <Link href={where.href} className="mt-5 inline-flex h-10 items-center rounded-xl bg-raised px-4 text-sm font-medium hover:bg-hover">{where.label} →</Link>
      </div>
    </div>
  );
}

/** 보정 화면은 데스크톱 전용(색 판단). 좁은 화면에서는 안내 */
export function DesktopOnly({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="grid h-full place-items-center p-8 text-center lg:hidden">
        {/* 휴대폰·태블릿(손가락)과 좁은 컴퓨터 창(마우스)을 나눠 안내 — 900px 컴퓨터 창에서 '컴퓨터로 하라'고 막혀 헷갈렸음(2026-12-08) */}
        <div className="[@media(pointer:fine)]:hidden"><p className="text-lg font-semibold">보정은 컴퓨터 화면에서 해 주세요</p>
          <p className="mt-2 text-sm text-text-2">색을 정확히 보려면 큰 화면이 필요해요. 진행 상황은 휴대폰에서도 볼 수 있어요.</p></div>
        <div className="hidden [@media(pointer:fine)]:block"><p className="text-lg font-semibold">창을 조금 더 넓혀 주세요</p>
          <p className="mt-2 text-sm text-text-2">보정 화면은 브라우저 창 가로가 1024px 이상일 때 열려요. 창을 넓히면 바로 이어져요.</p></div>
      </div>
      <div className="hidden h-full lg:block">{children}</div>
    </>
  );
}
