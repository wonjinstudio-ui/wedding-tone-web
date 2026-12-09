"use client";
// 신랑·신부 셀렉 현황(2026-12-09 대표님: 링크를 보낸 뒤 작가가 지금 상황을 알 수 있게, 내 결혼식 목록에서 바로).
// 위: 단계(보냄 → 열어 봄 → 고르는 중 → 다 골랐어요)와 언제 열었는지·골랐는지. 아래: 링크·비밀번호·고른 사진(ShareSection, 다운로드 화면과 같은 것)
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Check, CircleCheck, Heart, MailOpen, Send } from "lucide-react";

const STEP_ICON = [Send, MailOpen, Heart, CircleCheck];
import { OuterShell } from "@/components/app/outer-shell";
import { ShareSection } from "@/components/app/share-section";
import { api, fmt, type ShareInfo } from "@/lib/api";
import { ago, COUPLE_STEPS, coupleStep } from "@/lib/couple";
import { LIST } from "@/lib/entry";
import { useWedding } from "@/lib/hooks";
import { cn } from "@/lib/utils";

export default function CouplePage() {
  const { id } = useParams<{ id: string }>();
  const wq = useWedding(id);
  const w = wq.data?.wedding;
  const linkOnly = w?.stage === "link_only";
  // ShareSection과 같은 캐시(신랑·신부가 고르는 동안 15초마다 새로)
  const sq = useQuery({ queryKey: ["share", id], queryFn: () => api.share(id), refetchInterval: (q) => (q.state.data?.submitted_at ? 60_000 : 15_000) });

  return (
    <OuterShell active="weddings" width="wide">
      <div className="pt-8">
        {/* 목록의 '셀렉 현황'에서 들어오므로 돌아가기는 목록으로(2026-12-09 대표님). 다운로드 화면은 목록 줄·'다운로드' 버튼으로 */}
        <Link href={LIST} className="text-sm text-text-2 hover:text-text">← 내 결혼식</Link>
        <h1 className="mt-3 text-[34px] font-bold leading-tight tracking-[-0.02em]">{w?.title ?? " "}</h1>
        <p className="mt-1.5 text-[15px] text-text-2">신랑·신부 셀렉 현황</p>
      </div>
      {sq.data && <Status d={sq.data} />}
      {w && <ShareSection id={id} title={w.title} linkOnly={linkOnly} />}
    </OuterShell>
  );
}

function Status({ d }: { d: ShareInfo }) {
  const step = coupleStep({ open: !!d.share, opened_at: d.opened_at, picked: d.picked, limit: d.limit, submitted_at: d.submitted_at });
  if (step === null) return null;
  const facts: [string, string][] = [];
  if (d.share) facts.push(["링크 보낸 날", fmt.date(d.share.created_at)]);
  // 연 시각은 2026-12-09부터 적음 → 그 전에 열고 고른 링크는 기록이 없어 '안 열어 봤어요'라고 하지 않음
  if (d.share && (d.opened_at || step === 0)) facts.push(["처음 열어 본 때", d.opened_at ? when(d.opened_at) : "아직 안 열어 봤어요"]);
  if (d.share && d.seen_at && d.seen_at !== d.opened_at) facts.push(["마지막으로 본 때", when(d.seen_at)]);
  if (d.last_pick_at) facts.push(["마지막으로 고른 때", when(d.last_pick_at)]);
  facts.push(["고른 사진", d.limit != null ? `${fmt.n(d.picked)} / ${fmt.n(d.limit)}장` : `${fmt.n(d.picked)}장`]);
  if (d.submitted_at) facts.push(["다 골랐어요 누른 때", when(d.submitted_at)]);
  if (d.until) facts.push(["링크 닫히는 날", `${fmt.date(d.until)} · ${fmt.daysLeft(d.until)}일 남음`]);

  return (
    <section className="mt-7 rounded-[18px] bg-panel p-6 shadow-card lg:p-7" aria-label="셀렉 진행 단계">
      <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {COUPLE_STEPS.map((label, i) => {
          const done = i < step || step === 3;
          const now = i === step && step !== 3;
          return (
            <li key={label} aria-current={i === step ? "step" : undefined}
              className={cn("flex items-center gap-2.5 rounded-xl px-3.5 py-3 text-sm", now ? "bg-primary text-primary-foreground" : done ? "bg-raised text-text" : "bg-raised/50 text-text-3")}>
              <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-[12px] font-semibold tnum",
                now ? "bg-primary-foreground/20" : done ? "bg-success-fg/15 text-success-fg" : "bg-raised")}>
                {done ? <Check className="size-3.5" /> : (() => { const I = STEP_ICON[i]; return <I className="size-3.5" aria-hidden />; })()}
              </span>
              <span className="font-medium">{label}</span>
            </li>
          );
        })}
      </ol>
      <p className="mt-4 text-sm text-text-2">{NEXT[step]}</p>
      <dl className="mt-5 grid grid-cols-1 gap-x-10 border-t border-line pt-4 text-sm sm:grid-cols-2">
        {facts.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 py-1.5">
            <dt className="text-text-3">{k}</dt><dd className="text-right font-medium tnum">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const NEXT = [
  "링크를 보냈지만 아직 열어 보지 않았어요. 며칠 지나도 그대로면 신랑·신부에게 한 번 더 알려 주세요.",
  "링크를 열어 봤어요. 아직 하트를 누른 사진은 없어요.",
  "신랑·신부가 사진을 고르고 있어요. 다 고르면 여기에 '다 골랐어요'로 바뀌어요.",
  "셀렉이 끝났어요. 아래에서 라이트룸 검색용 이름을 복사해 원본을 찾으세요.",
] as const;

function when(iso: string) {
  return `${fmt.date(iso)} ${new Date(iso).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" })} (${ago(iso)})`;
}
