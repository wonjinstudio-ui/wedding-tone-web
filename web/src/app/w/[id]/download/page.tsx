"use client";
// 다운로드 · 신랑·신부에게 보내기(2026-12-08 개편, 설계 3-4·5절). 금액·결과물·보관 기간을 한 화면에 숨김없이. DESIGN.md 12절
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ReactCompareSlider, ReactCompareSliderImage } from "react-compare-slider";
import { Check, Copy, Heart, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Bar } from "@/components/app/bits";
import { OuterShell } from "@/components/app/outer-shell";
import { api, ApiError, COPY, fmt, renderUrl, type LookSpec, type Photo } from "@/lib/api";
import { cn } from "@/lib/utils";
import { lookSpec, SKIN_TONES, useAccountPrefs, useMe, useWedding } from "@/lib/hooks";
import { usePreview } from "@/lib/preview";
import { lightroomNames, notesList } from "@/lib/select-copy";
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
  const lq = useQuery({ queryKey: ["looks"], queryFn: api.looks });
  const { look, lookAdj, skin } = useAccountPrefs();
  const spec = lookSpec(look, lookAdj, skin);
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
  const skinName = skin ? SKIN_TONES.find((t) => t.key === skin.key)?.name : undefined;
  const filterName = look ? (lq.data?.find((l) => l.key === look)?.name ?? look) + (lookAdj?.[look] ? " · 조정함" : "") : skinName ? "" : "필터 없음";
  const lookName = [filterName, skinName].filter(Boolean).join(" + ");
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
      await api.exportZip(id, spec, lookName);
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
                itemTwo={<After id={id} pid={pid} spec={spec} />} />
              <figcaption className="mt-2 flex justify-between text-xs text-text-3"><span>← 보정 전</span><span>보정 후 · {lookName} →</span></figcaption>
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
          <dl className="text-sm">
            <Row k="사진" v={w?.progress ? <>{fmt.n(w.progress.photos - excluded)}장{excluded > 0 && <span className="font-normal text-text-3"> (제외한 {fmt.n(excluded)}장 빼고)</span>}</> : "-"} />
            <Row k="필터" v={lookName} />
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
                {doneJob.look_name !== lookName ? (
                  // 필터 화면에서 다른 필터를 고르고 돌아온 경우(예전 작업은 이름 기록이 없어 늘 보임): 고른 필터 이름을 적은 버튼으로 다시 만들기
                  <>
                    <Button variant="secondary" className="mt-5 h-11 w-full rounded-xl text-[14px]" onClick={start} disabled={busy}>
                      {busy ? <Loader2 className="animate-spin" /> : null}{withRo(lookName)} 다시 만들기
                    </Button>
                    <Link className="mt-3 inline-block text-sm text-text-2 underline underline-offset-4 hover:text-text" href={`/w/${id}/filter`}>다른 필터 고르기</Link>
                  </>
                ) : (
                  <Link className="mt-5 inline-block text-sm text-text-2 underline underline-offset-4 hover:text-text" href={`/w/${id}/filter`}>필터를 바꿔 다시 만들기</Link>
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

      {done && <ShareSection id={id} title={w?.title ?? ""} />}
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

/** 신랑·신부에게 보내기 + 신랑·신부가 고른 사진(설계 5절): 링크·비밀번호, 고를 장수, 셀렉 완료·다시 열기, 라이트룸으로 넘기기 */
function ShareSection({ id, title, linkOnly }: { id: string; title: string; linkOnly?: boolean }) {
  const qc = useQueryClient();
  const sq = useQuery({ queryKey: ["share", id], queryFn: () => api.share(id),
    // 신랑·신부가 고르는 동안은 15초마다(고른 사진이 금방 보이게), 셀렉이 끝났으면 1분마다
    refetchInterval: (q) => (q.state.data?.submitted_at ? 60_000 : 15_000) });
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [limitDraft, setLimitDraft] = useState<string | null>(null);
  const [confirmAsk, confirmEl] = useConfirm();   // 브라우저 기본 confirm 대신 화면 안 확인 창(2026-12-08)
  const d = sq.data;

  // 30초 새로 고침에서 '다 골랐어요'가 처음 보이면 알림(허락한 작가만)
  const prevSubmitted = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!d) return;
    const prev = prevSubmitted.current;
    prevSubmitted.current = d.submitted_at;
    if (prev === null && d.submitted_at && typeof Notification !== "undefined" && Notification.permission === "granted")
      new Notification("신랑·신부가 셀렉을 마쳤어요", { body: `${title} — 하트 ${d.picked}장` });
  }, [d, title]);

  // 목록의 작은 사진: 파일 이름 → 사진 번호(전체 확인과 같은 캐시)
  const hasPicks = !!d && d.picks.length > 0;
  const pq = useQuery({
    queryKey: ["photos", id], enabled: hasPicks && !linkOnly,   // 링크만 남은 결혼식은 작업 사진이 지워져 작은 사진 없음
    queryFn: async () => {
      const out: Photo[] = [];
      for (let off = 0; ; off += 1000) {
        const r = await api.photos(id, { offset: off, limit: 1000 });
        out.push(...r.items);
        if (out.length >= r.total || !r.items.length) return out;
      }
    },
  });
  const idOf = new Map((pq.data ?? []).map((p) => [p.name, p.id]));

  if (!d) return null;
  const s = d.share;
  const picked = d.picks.filter((p) => p.picked);
  const notes = d.picks.filter((p) => p.note);
  const submitted = !!d.submitted_at;
  const defaultLimit = Math.min(30, d.photos || 30);
  const limitText = limitDraft ?? String(d.limit ?? defaultLimit);
  const limitNum = Number(limitText);
  const limitOk = Number.isInteger(limitNum) && limitNum >= 1 && limitNum <= Math.min(500, d.photos);

  async function run(fn: () => Promise<unknown>, ok?: string) {
    setBusy(true);
    try { await fn(); await qc.invalidateQueries({ queryKey: ["share", id] }); if (ok) toast(ok); setLimitDraft(null); }
    catch (x) { toast.error(x instanceof ApiError ? x.message : "잠시 뒤에 다시 시도해 주세요"); }
    setBusy(false);
  }
  async function copy(key: string, text: string) {
    // 아이콘만 1.5초 바뀌어 알아채기 어려웠음 → 알림도 함께(2026-12-08 사용성 시험)
    try { await navigator.clipboard.writeText(text); setCopied(key); setTimeout(() => setCopied(null), 1500); toast("복사했어요"); }
    catch { toast.error("복사하지 못했어요. 직접 선택해 복사해 주세요"); }
  }
  const ask = d.limit != null ? `마음에 드는 사진 ${fmt.n(d.limit)}장에 하트를 누르고, 다 고르면 '다 골랐어요'를 눌러 주세요.` : "마음에 드는 사진에 하트를 눌러 주세요.";
  const message = s ? `${title} 사진이에요.\n${s.url}\n비밀번호 ${s.pin}\n${d.until ? `${fmt.date(d.until)}까지 볼 수 있어요. ` : ""}${ask} 사진마다 메모도 남길 수 있어요.` : "";

  const limitField = (
    <label className="flex items-center gap-2 text-sm">
      <span className="text-text-2">고를 장수</span>
      <input type="number" inputMode="numeric" min={1} max={Math.min(500, d.photos)} value={limitText} disabled={submitted || busy}
        onChange={(e) => setLimitDraft(e.target.value)} aria-invalid={!limitOk}
        className="h-9 w-20 rounded-lg border border-line-strong bg-bg px-2.5 text-right tnum outline-none focus:border-text disabled:opacity-60 aria-invalid:border-danger-fg" />
      <span className="text-text-2">장</span>
    </label>
  );

  return (
    <section id="share" className="mt-8 scroll-mt-20 grid grid-cols-1 gap-8 rounded-[18px] bg-panel p-6 shadow-card lg:grid-cols-2 lg:gap-10 lg:p-7">
      <div>
        <h2 className="text-[18px] font-bold">신랑·신부에게 보내기</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-text-2">{COPY.share}</p>
        {!d.ready ? (
          <p className="mt-5 rounded-xl bg-raised px-4 py-3 text-sm text-text-2">신랑·신부 링크 사진은 다운로드 파일을 만들 때 같이 만들어져요. 필터를 바꿔 다시 만들면 링크 사진도 그 사진으로 바뀌어요.</p>
        ) : !s ? (
          <div className="mt-5 space-y-4">
            {limitField}
            <p className="text-[13px] leading-relaxed text-text-3">신랑·신부가 이 장수까지 하트를 누를 수 있어요. 링크를 만든 뒤에도 셀렉이 끝나기 전에는 바꿀 수 있어요.<br />링크는 만든 날부터 30일 열려요. 필요하면 30일씩, 오늘부터 최대 90일까지 늘릴 수 있어요.</p>
            <Button className="h-11 rounded-xl px-6 text-[14px]" disabled={busy || !limitOk} onClick={() => run(() => api.createShare(id, limitNum))}>
              {busy ? <Loader2 className="animate-spin" /> : null}링크 만들기 · 사진 {fmt.n(d.photos)}장
            </Button>
          </div>
        ) : (
          <>
            <div className="mt-4 flex flex-wrap gap-2">
              <code className="min-w-0 flex-1 truncate rounded-[10px] bg-raised px-3 py-2.5 text-sm">{s.url}</code>
              <span className="flex items-center gap-2 rounded-[10px] bg-raised px-3 py-2.5 text-sm">
                <span className="text-xs text-text-3">비밀번호</span><b className="tnum tracking-[0.2em]">{s.pin}</b>
              </span>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <Button className="h-9 rounded-[10px] text-[13px]" onClick={() => copy("msg", message)}>{copied === "msg" ? <Check /> : <Copy />}보낼 문장 복사</Button>
              <Button variant="secondary" className="h-9 rounded-[10px] text-[13px]" onClick={() => copy("url", s.url)}>{copied === "url" ? <Check /> : <Copy />}링크만 복사</Button>
              <span className="flex-1" />
              <Button variant="ghost" className="h-9 rounded-[10px] text-[13px]" disabled={busy}
                onClick={async () => { if (await confirmAsk({ title: "새 링크와 비밀번호로 바꿀까요?", body: "지금 링크와 비밀번호는 더 열리지 않아요. 고른 사진과 메모는 그대로예요.", ok: "새 링크로 바꾸기" })) run(() => api.createShare(id)); }}>새 링크로 바꾸기</Button>
              <Button variant="ghost" className="h-9 rounded-[10px] text-[13px]" disabled={busy}
                onClick={async () => { if (await confirmAsk({ title: "링크를 끌까요?", body: linkOnly ? "보관 기간이 끝난 결혼식이라, 링크를 끄면 링크 사진과 하트·메모도 곧 지워져요. 목록을 먼저 복사해 두세요." : "신랑·신부가 더 열 수 없어요. 고른 사진과 메모는 그대로예요.", ok: "링크 끄기", danger: true })) run(() => api.deleteShare(id)); }}>링크 끄기</Button>
            </div>
            {d.until && (
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] tnum">
                <span className={cn(fmt.daysLeft(d.until) <= 3 ? "text-warn-fg" : "text-text-2")}>링크는 {fmt.date(d.until)}까지 열려요 · {fmt.daysLeft(d.until)}일 남음</span>
                {d.can_extend ? (
                  <button className="text-text-2 underline underline-offset-4 hover:text-text disabled:opacity-60" disabled={busy}
                    onClick={() => run(async () => { const r = await api.extendShare(id); toast(`${fmt.date(r.until)}까지 늘렸어요`); })}>30일 늘리기</button>
                ) : <span className="text-text-3">최대 기간(오늘부터 90일)까지 늘렸어요</span>}
              </div>
            )}
            {!d.zip_until && <p className="mt-1.5 text-[13px] text-text-3">전체 받기(ZIP)는 보관 기간이 끝나 닫혔어요. 신랑·신부는 사진을 한 장씩 받을 수 있어요.</p>}
            <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4">
              {d.limit == null && !limitDraft ? (
                <>
                  <span className="text-sm text-text-2">고를 장수 제한 없음</span>
                  {!submitted && <button className="text-sm text-text-2 underline underline-offset-4 hover:text-text" onClick={() => setLimitDraft(String(Math.max(defaultLimit, d.picked)))}>장수 정하기</button>}
                </>
              ) : (
                <>
                  {limitField}
                  {!submitted && limitDraft != null && limitNum !== d.limit && (
                    <Button variant="secondary" className="h-9 rounded-[10px] text-[13px]" disabled={busy || !limitOk}
                      onClick={() => run(() => api.setShareLimit(id, limitNum), `고를 장수를 ${fmt.n(limitNum)}장으로 바꿨어요`)}>바꾸기</Button>
                  )}
                </>
              )}
              {submitted && <span className="text-[13px] text-text-3">셀렉이 끝나 바꿀 수 없어요</span>}
            </div>
          </>
        )}
      </div>

      <div>
        <h2 className="flex flex-wrap items-baseline justify-between gap-2 text-[18px] font-bold">
          신랑·신부가 고른 사진
          <span className="text-[13px] font-medium text-text-2 tnum">하트 {fmt.n(picked.length)}장 · 메모 {fmt.n(notes.length)}개</span>
        </h2>
        {submitted ? (
          <div className="mt-3 rounded-xl bg-raised px-4 py-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="flex items-center gap-2 text-sm font-semibold"><span className="size-2 rounded-full bg-success-fg" aria-hidden />셀렉 완료 · {fmt.date(d.submitted_at!)}</span>
              <span className="flex-1" />
              <button className="text-[13px] text-text-2 underline underline-offset-4 hover:text-text" disabled={busy}
                onClick={async () => { if (await confirmAsk({ title: "셀렉을 다시 열까요?", body: "신랑·신부가 하트와 메모를 다시 바꿀 수 있고, 다 고르면 다시 보내야 해요.", ok: "다시 열기" })) run(() => api.reopenShare(id), "셀렉을 다시 열었어요"); }}>
                셀렉 다시 열기</button>
            </div>
            <p className="mt-1 text-[13px] text-text-2">{fmt.date(d.until && d.until > d.delete_at ? d.until : d.delete_at)}에 하트·메모도 지워져요 — 그 전에 목록을 복사해 두세요.</p>
          </div>
        ) : s ? (
          <p className="mt-3 flex items-center gap-2 text-sm text-text-2 tnum">
            <span className="size-2 animate-pulse rounded-full bg-text-3" aria-hidden />
            고르는 중 · {d.limit != null ? `${fmt.n(d.picked)} / ${fmt.n(d.limit)}장` : `${fmt.n(d.picked)}장`}
          </p>
        ) : null}

        {picked.length > 0 && (
          <div className="mt-4">
            <div className="flex flex-wrap gap-2">
              <Button variant={submitted ? "default" : "secondary"} className="h-9 rounded-[10px] text-[13px]" onClick={() => copy("lr", lightroomNames(d.picks))}>
                {copied === "lr" ? <Check /> : <Copy />}라이트룸 검색용 이름 복사</Button>
              <Button variant="secondary" className="h-9 rounded-[10px] text-[13px]" onClick={() => copy("notes", notesList(d.picks))}>
                {copied === "notes" ? <Check /> : <Copy />}메모 포함 목록 복사</Button>
            </div>
            <p className="mt-2 text-[13px] leading-relaxed text-text-3">
              원본과 파일 이름이 같으면 라이트룸 라이브러리 텍스트 필터에 붙여 넣어 바로 찾을 수 있어요. 필터를 &apos;파일 이름&apos;과 &apos;포함&apos;으로 바꿔 주세요(&apos;모두 포함&apos;이면 아무것도 안 나와요).{" "}
              <Link href="/guide#lr" className="text-text-2 underline underline-offset-4 hover:text-text">자세히 →</Link>
            </p>
          </div>
        )}

        {d.picks.length === 0 ? (
          <p className="mt-4 text-sm text-text-3">아직 고른 사진이 없어요. 신랑·신부가 하트를 누르거나 메모를 남기면 여기에 모여요.</p>
        ) : (
          <ul className="mt-4 max-h-[420px] divide-y divide-line overflow-y-auto rounded-xl border border-line">
            {d.picks.map((p) => {
              const pid = idOf.get(p.name);
              return (
                <li key={p.name} className="flex items-start gap-3 px-3 py-2.5 text-sm">
                  {!linkOnly && (
                    <span className="h-10 w-14 shrink-0 overflow-hidden rounded bg-raised">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {pid != null && <img src={renderUrl(id, pid, { mode: "learn", edge: 160 })} alt="" className="size-full object-cover" loading="lazy" />}
                    </span>
                  )}
                  <Heart className={cn("mt-0.5 size-4 shrink-0", p.picked ? "fill-current text-text" : "text-text-3")} aria-label={p.picked ? "하트" : "하트 없음"} />
                  <span className="w-32 shrink-0 truncate font-medium tnum">{p.name}</span>
                  <span className="min-w-0 flex-1 whitespace-pre-wrap break-words text-text-2">{p.note || "—"}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {confirmEl}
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

/** 보정 후 그림: 조정한 필터도 보이도록 POST 미리보기(오기 전엔 이름만으로 그린 그림) */
function After({ id, pid, spec }: { id: string; pid: number; spec: LookSpec }) {
  const adjusted = !!spec && typeof spec === "object";
  const { url } = usePreview(id, adjusted ? pid : null, { mode: "learn", edge: 1200, look: spec });
  const plain = renderUrl(id, pid, { mode: "learn", edge: 1200, look: typeof spec === "string" ? spec : adjusted ? spec.base : null });
  return <ReactCompareSliderImage src={(adjusted && url) || plain} alt="보정 후" />;
}
