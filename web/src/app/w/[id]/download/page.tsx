"use client";
// 다운로드 · 신랑·신부에게 보내기(2026-12-08 개편, 설계 3-4·5절). 금액·결과물·보관 기간을 한 화면에 숨김없이. DESIGN.md 12절
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ReactCompareSlider, ReactCompareSliderImage } from "react-compare-slider";
import { FileArchive, Heart, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Bar } from "@/components/app/bits";
import { OuterShell } from "@/components/app/outer-shell";
import { api, ApiError, COPY, fmt, renderUrl } from "@/lib/api";
import { etaText, remainingMin } from "@/lib/eta";
import { cn } from "@/lib/utils";
import { useMe, useWedding } from "@/lib/hooks";
import { ago, coupleLine } from "@/lib/couple";
import { ShareSection } from "@/components/app/share-section";
import { StudioInfo } from "@/components/app/studio-info";
import { useConfirm } from "@/components/app/confirm";
import { StepTrail } from "@/components/app/work-shell";

export default function DownloadPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const [askStop, stopEl] = useConfirm();   // 몇 분 걸린 내보내기를 한 번 잘못 눌러 잃지 않게(2026-12-09)
  const me = useMe();
  const wq = useWedding(id);
  const linkOnly = wq.data?.wedding.stage === "link_only";   // 보관 기간이 끝나 원본·결과는 지우고 신랑·신부 링크만 남은 결혼식
  const zq = useQuery({ queryKey: ["zones", id], queryFn: () => api.zones(id), enabled: !!wq.data && !linkOnly });
  const [busy, setBusy] = useState(false);
  const [needPay, setNeedPay] = useState(false);
  const [plan, setPlan] = useState<"wedding" | "month">("wedding");
  const [shown, setShown] = useState(0);

  const w = wq.data?.wedding;
  // 7차: 마지막 내보내기(진행 중·멈춤·실패일 수 있음)와 마지막으로 '끝난' 내보내기를 따로 봄 → 다시 만들다 멈춰도 이미 만든 ZIP은 그대로
  const exportJob = wq.data?.jobs.find((j) => j.kind === "export");
  const doneJob = wq.data?.jobs.find((j) => j.kind === "export" && j.state === "done");
  const running = exportJob && ["queued", "running"].includes(exportJob.state);
  const done = !!doneJob;
  const stopped = exportJob?.state === "canceled";
  const freeLeft = me.data?.user.free_weddings_left ?? 0;
  const subActive = !!wq.data?.sub_until;
  const willUseFree = !w?.paid && !subActive && freeLeft > 0;
  const refs = zq.data?.slice(0, 6).map((z) => z.ref) ?? [];
  const pid = refs[Math.min(shown, refs.length - 1)];
  const ready = !!w && !!me.data;   // 계정·결혼식 정보가 오기 전에는 결제 패널을 그리지 않음(체험 작가에게 결제 버튼이 잠깐 보이던 문제)
  const excluded = w?.progress?.excluded ?? 0;

  // 알림을 허용한 작가에게는 다른 창을 보는 동안 끝났을 때 알려 줌(사진 분석 화면과 같은 방식)
  const wasRunning = useRef(false);
  useEffect(() => {
    if (running) wasRunning.current = true;
    else if (done && wasRunning.current) {
      wasRunning.current = false;
      if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.hidden)
        new Notification("다운로드 파일을 다 만들었어요", { body: `${w?.title ?? ""} — 다운로드할 수 있어요` });
    }
  }, [running, done, w?.title]);

  async function start() {
    setBusy(true);
    try {
      await api.exportZip(id, null);   // 2026-12-09 필터·피부 톤을 뺌(서버도 보정만 만듦)
      await qc.invalidateQueries({ queryKey: ["wedding", id] });
      await qc.invalidateQueries({ queryKey: ["me"] });
    } catch (x) {
      if (x instanceof ApiError && x.status === 402) setNeedPay(true);
      else toast.error(x instanceof ApiError ? x.message : "시작하지 못했어요");
    }
    setBusy(false);
  }

  async function pay() {
    setBusy(true);
    try { await api.devPay(id, plan); setNeedPay(false); await qc.invalidateQueries({ queryKey: ["me"] }); await qc.invalidateQueries({ queryKey: ["wedding", id] }); await start(); }
    catch (x) { toast.error(x instanceof ApiError && x.status === 404 ? "결제 연결을 준비하고 있어요" : "결제하지 못했어요"); }
    setBusy(false);
  }

  if (linkOnly) return (
    <OuterShell active="weddings" width="wide">
      <div className="pt-8">
        <h1 className="text-[34px] font-bold leading-tight tracking-[-0.02em]">{w?.title}</h1>
        <p className="mt-1.5 text-[15px] leading-relaxed text-text-2">보관 기간이 끝나 올린 사진과 다운로드 파일은 지웠어요. 신랑·신부 링크의 사진과 하트·메모만 링크가 닫힐 때까지 남아 있어요.</p>
      </div>
      <ShareSection id={id} title={w?.title ?? ""} linkOnly />
    </OuterShell>
  );

  return (
    <OuterShell active="weddings" width="wide">
      {stopEl}
      <div className="pt-8">
        <StepTrail id={id} wedding={w} />
        <h1 className="mt-3 text-[34px] font-bold leading-tight tracking-[-0.02em]">{w?.title ?? " "}</h1>
        <p className="mt-1.5 text-[15px] text-text-2">
          {running ? "다운로드 파일을 만드는 중이에요." : done ? "다운로드할 수 있어요." : "마지막으로 보정 전후를 보고, 다운로드하세요."}
        </p>
      </div>

      <div className="mt-7 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_400px]">
        <section>
          {pid != null ? (
            <figure>
              <ReactCompareSlider key={pid} className="relative overflow-hidden rounded-[14px] bg-raised" style={{ aspectRatio: "3 / 2" }}
                itemOne={<ReactCompareSliderImage src={renderUrl(id, pid, { mode: "before", edge: 1200 })} alt="보정 전" />}
                itemTwo={<ReactCompareSliderImage src={renderUrl(id, pid, { mode: "learn", edge: 1200 })} alt="보정 후" />} />
              <figcaption className="mt-2 flex justify-between text-xs text-text-3"><span>← 보정 전</span><span>보정 후 →</span></figcaption>
            </figure>
          ) : <div className="rounded-[14px] bg-raised" style={{ aspectRatio: "3 / 2" }} />}
          {refs.length > 1 && (
            <div className="mt-2.5 flex gap-1.5" role="radiogroup" aria-label="비교할 사진">
              {refs.map((r, i) => (
                <button key={r} type="button" role="radio" aria-checked={r === pid} onClick={() => setShown(i)}
                  className={cn("h-14 w-20 overflow-hidden rounded-md outline-2 outline-offset-1", r === pid ? "outline outline-text" : "opacity-70 hover:opacity-100")}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={renderUrl(id, r, { mode: "learn", edge: 160 })} alt={`장면 ${i + 1} 기준 사진`} className="size-full object-cover" loading="lazy" />
                </button>
              ))}
            </div>
          )}
        </section>

        <aside className="h-fit rounded-[18px] bg-panel p-6 shadow-card lg:sticky lg:top-[84px]">
          <h2 className="flex items-center gap-2 text-[15px] font-bold"><FileArchive className="size-4 text-text-2" aria-hidden />다운로드 파일</h2>
          <dl className="mt-2 text-sm">
            <Row k="사진" v={w?.progress ? <>{fmt.n(w.progress.photos - excluded)}장{excluded > 0 && <span className="font-normal text-text-3"> (제외한 {fmt.n(excluded)}장 빼고)</span>}</> : "-"} />
            <Row k="파일" v="긴 변 2400px JPG" />
            <Row k="파일 이름" v="원본 이름·촬영 날짜 그대로" />
            <Row k="다시 받기" v={w ? `${fmt.date(w.delete_at)}까지` : "-"} last />
          </dl>

          <div className="mt-6">
            {running && exportJob ? (
              <>
                <div className="flex items-baseline justify-between gap-3 text-sm tnum">
                  <span className="text-[22px] font-semibold">{Math.round(exportJob.progress * 100)}%</span>
                  <span className="text-right text-text-2">{exportJob.state === "queued" ? "차례를 기다리는 중 · 먼저 맡긴 작업이 끝나면 시작해요" : exportJob.message}</span>
                </div>
                <Bar value={exportJob.progress} className="mt-3" />
                {exportJob.state === "running" && (
                  <p className="mt-2 text-sm text-text-2 tnum" aria-live="polite">{etaText(remainingMin(exportJob.progress, exportJob.elapsed_s))}</p>
                )}
                <p className="mt-4 text-sm text-text-2">{COPY.leave}</p>
                <button className="mt-5 text-sm text-text-2 underline underline-offset-4 hover:text-text"
                  onClick={async () => {
                    if (!(await askStop({ title: "파일 만들기를 멈출까요?", body: "지금까지 만든 부분은 버려지고, 다시 만들면 처음부터 시작해요.", ok: "멈추기", cancel: "계속 만들기", danger: true }))) return;
                    try { await api.cancelJob(id, exportJob.id); await qc.invalidateQueries({ queryKey: ["wedding", id] }); }
                    catch (x) { toast.error(x instanceof ApiError ? x.message : "멈추지 못했어요"); }
                  }}>멈추기</button>
                {doneJob && (
                  <p className="mt-5 border-t border-line pt-4 text-sm text-text-2">
                    먼저 만든 파일도 그대로 다운로드할 수 있어요.{" "}
                    <a className="font-medium text-text underline underline-offset-4" href={`/api/weddings/${id}/download/${doneJob.id}`}>{doneJob.look_name ? `${doneJob.look_name} 다운로드` : "다운로드"}</a>
                  </p>
                )}
              </>
            ) : done && doneJob ? (
              <>
                {stopped && <Note>다시 만들기를 멈췄어요. 먼저 만든 파일은 그대로 다운로드할 수 있어요.</Note>}
                <Button className="h-[50px] w-full rounded-xl text-[15px]" render={<a href={`/api/weddings/${id}/download/${doneJob.id}`} />} nativeButton={false}>
                  다운로드 (ZIP{doneJob.result && typeof doneJob.result.bytes === "number" && doneJob.result.bytes >= 1e6 ? ` · ${fmt.n(Math.round(doneJob.result.bytes / 1e6))}MB` : ""})
                </Button>
                <p className="mt-3 text-center text-[13px] text-text-2">{doneJob.look_name ? `${withRo(doneJob.look_name)} 만든 파일이에요. ` : ""}{w && `${fmt.date(w.delete_at)}까지 다시 받을 수 있어요.`}</p>
                {doneJob.look_name && (
                  // 필터를 빼기 전(2026-12-09)에 필터를 넣어 만든 파일: 보정만 한 파일로 다시 만들 수 있게
                  <Button variant="secondary" className="mt-5 h-11 w-full rounded-xl text-[14px]" onClick={start} disabled={busy}>
                    {busy ? <Loader2 className="animate-spin" /> : null}필터 없이 다시 만들기
                  </Button>
                )}
                {/* 다음 할 일이 화면 아래(스크롤해야 보임)에 있어 놓치기 쉬웠음 → 바로 가는 안내(2026-12-08 사용성 시험) */}
                <button type="button" onClick={() => document.getElementById("share")?.scrollIntoView({ behavior: "smooth", block: "start" })}
                  className="mt-5 flex w-full items-center justify-between rounded-xl bg-raised px-4 py-3 text-left text-sm hover:bg-hover">
                  <span><span className="font-medium text-text">다음: 신랑·신부에게 보내기</span><span className="block text-[12.5px] text-text-3">링크와 비밀번호로 사진을 보고 셀렉해요</span></span>
                  <span aria-hidden className="text-text-2">↓</span>
                </button>
              </>
            ) : w && (["uploading", "analyzing", "analyze_failed"].includes(w.stage) || w.progress?.learned === false) ? (
              <Note>
                {w.progress?.learned === false ? "나머지 사진에 적용한 뒤에 다운로드 파일을 만들 수 있어요. " : "사진 분석과 보정을 마친 뒤에 다운로드 파일을 만들 수 있어요. "}
                <Link className="font-medium text-text underline underline-offset-4" href={`/w/${id}/${w.progress?.learned === false ? "fixes" : "processing"}`}>
                  {w.progress?.learned === false ? "직접 맞추기 화면으로" : "분석 화면으로"}</Link>
              </Note>
            ) : !ready ? (
              <div className="h-[50px] rounded-xl bg-raised" aria-hidden />
            ) : needPay || (!w?.paid && freeLeft === 0 && !subActive) ? (
              <>
                {/* 가격 두 가지(2026-12-08, 28번 배울 점 3): 비수기는 1건씩, 성수기는 30일 무제한 */}
                <p className="text-[13px] font-semibold text-text-3">결제 방식</p>
                <div role="radiogroup" aria-label="결제 방식" className="mt-2.5 space-y-2.5">
                  <PlanOption on={plan === "wedding"} onClick={() => setPlan("wedding")} name="이 결혼식만" price={wq.data?.price_krw ?? 14900}
                    desc="이 결혼식 1건을 받아요." />
                  <PlanOption on={plan === "month"} onClick={() => setPlan("month")} name="30일 무제한" price={wq.data?.sub_krw ?? 39000}
                    desc="30일 동안 결혼식 수와 상관없이 받아요. 자동으로 다시 결제되지 않아요." />
                </div>
                {/* TODO(출시 전 결정): 부가세 포함 여부 표기, 환불 정책 링크 — DESIGN.md 2절 6 */}
                <Button className="mt-5 h-[50px] w-full rounded-xl text-[15px]" onClick={pay} disabled={busy}>
                  {busy ? <Loader2 className="animate-spin" /> : null}결제하고 다운로드
                </Button>
                <p className="mt-3 text-center text-[13px] text-text-2">{COPY.noPay}</p>
              </>
            ) : (
              <>
                {stopped && <Note>만들기를 멈췄어요. 언제든 다시 시작할 수 있어요.</Note>}
                {exportJob?.state === "failed" && <Note danger>{exportJob.error?.split("\n")[0] || "다운로드 파일을 만들지 못했어요. 다시 시도해 주세요."}</Note>}
                {wq.data?.sub_until && !w?.paid ? <Note>30일 무제한 이용 중이에요 · {fmt.date(wq.data.sub_until)}까지</Note>
                  : willUseFree && <Note>{COPY.trial} {COPY.noPay}</Note>}
                <Button className="h-[50px] w-full rounded-xl text-[15px]" onClick={start} disabled={busy}>
                  {busy ? <Loader2 className="animate-spin" /> : null}다운로드 파일 만들기
                </Button>
                <p className="mt-3 text-center text-[13px] text-text-2">{COPY.leave}</p>
              </>
            )}
          </div>
          <p className="mt-6 border-t border-line pt-4 text-xs leading-relaxed text-text-3">{COPY.retention} {COPY.retentionLink}</p>
        </aside>
      </div>

      {done && <CoupleCard id={id} title={w?.title ?? ""} />}
    </OuterShell>
  );
}

function Note({ children, danger }: { children: React.ReactNode; danger?: boolean }) {
  return <p className={cn("mb-4 rounded-xl bg-raised px-4 py-3 text-sm leading-relaxed", danger ? "text-danger-fg" : "text-text-2")}>{children}</p>;
}

/** '(으)로': 마지막 한글 글자에 받침이 있으면 '으로'(ㄹ 받침은 '로') — "봄날 필름으로", "몽환 글로우로" */
function withRo(name: string) {
  const ch = [...name].reverse().find((c) => c >= "가" && c <= "힣");
  if (!ch) return `${name}로`;
  const jong = (ch.charCodeAt(0) - 0xac00) % 28;
  return `${name}${jong === 0 || jong === 8 ? "로" : "으로"}`;
}

function PlanOption({ on, onClick, name, price, desc }: { on: boolean; onClick: () => void; name: string; price: number; desc: string }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onClick}
      className={cn("flex w-full items-start gap-3.5 rounded-[14px] border-[1.5px] p-4 text-left transition-colors", on ? "border-text" : "border-line-strong hover:bg-hover")}>
      <span className={cn("mt-0.5 size-[18px] shrink-0 rounded-full", on ? "border-[5.5px] border-text" : "border-[1.5px] border-line-strong")} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold">{name}</span>
        <span className="mt-1 block text-[13px] leading-relaxed text-text-2">{desc}</span>
      </span>
      <span className="whitespace-nowrap text-[15px] font-semibold tnum">{fmt.krw(price)}</span>
    </button>
  );
}

/** 링크를 만들기 전에는 보내기(만들면 현황 페이지로), 만든 뒤에는 한 줄 현황 + '현황 보기'(2026-12-09 대표님) */
function CoupleCard({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const sq = useQuery({ queryKey: ["share", id], queryFn: () => api.share(id), refetchInterval: 30_000 });
  const d = sq.data;
  if (!d) return null;
  if (!d.share && !d.submitted_at) return <ShareSection id={id} title={title} onCreated={() => router.push(`/w/${id}/couple`)} />;
  const line = coupleLine({ open: !!d.share, opened_at: d.opened_at, picked: d.picked, limit: d.limit, submitted_at: d.submitted_at });
  return (
    <section id="share" className="mt-8 flex scroll-mt-20 flex-wrap items-center gap-4 rounded-[18px] bg-panel p-6 shadow-card lg:p-7">
      <div className="min-w-0 flex-1">
        <h2 className="flex items-center gap-2 text-[18px] font-bold"><Heart className="size-[18px] text-text-2" aria-hidden />신랑·신부 셀렉</h2>
        <p className="mt-1.5 text-sm text-text-2 tnum">{line}{d.share && d.seen_at ? ` · 마지막으로 본 때 ${ago(d.seen_at)}` : ""}</p>
      </div>
      <Button className="h-11 rounded-xl px-5 text-[14px]" render={<Link href={`/w/${id}/couple`} />} nativeButton={false}>현황 보기 →</Button>
      {/* 링크를 만든 뒤에도 작가 정보를 여기서 바로 고치게(2026-12-09 대표님) */}
      <div className="basis-full"><StudioInfo linkOpen={!!d.share} /></div>
    </section>
  );
}

function Row({ k, v, last }: { k: string; v: React.ReactNode; last?: boolean }) {
  return (
    <div className={cn("flex justify-between gap-4 py-3", !last && "border-b border-line")}>
      <dt className="text-text-3">{k}</dt><dd className="text-right font-medium tnum">{v}</dd>
    </div>
  );
}


