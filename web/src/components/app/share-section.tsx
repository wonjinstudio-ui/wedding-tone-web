"use client";
// 신랑·신부에게 보내기 + 고른 사진(2026-12-08 다운로드 화면에서, 2026-12-09 '신랑·신부' 현황 페이지와 함께 쓰려고 따로 뺌)
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Heart, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/app/confirm";
import { StudioInfo } from "@/components/app/studio-info";
import { api, ApiError, COPY, fmt, renderUrl, type Photo } from "@/lib/api";
import { lightroomNames, notesList } from "@/lib/select-copy";
import { cn } from "@/lib/utils";

/** 신랑·신부에게 보내기 + 신랑·신부가 고른 사진(설계 5절): 링크·비밀번호, 고를 장수, 셀렉 완료·다시 열기, 라이트룸으로 넘기기 */
export function ShareSection({ id, title, linkOnly, onCreated }: { id: string; title: string; linkOnly?: boolean; onCreated?: () => void }) {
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
        <h2 className="flex items-center gap-2 text-[18px] font-bold"><Send className="size-[18px] text-text-2" aria-hidden />신랑·신부에게 보내기</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-text-2">{COPY.share}</p>
        {!d.ready ? (
          <p className="mt-5 rounded-xl bg-raised px-4 py-3 text-sm text-text-2">신랑·신부 링크 사진은 다운로드 파일을 만들 때 같이 만들어져요. 다시 만들면 링크 사진도 새 사진으로 바뀌어요.</p>
        ) : !s ? (
          <div className="mt-5 space-y-4">
            {limitField}
            <p className="text-[13px] leading-relaxed text-text-3">신랑·신부가 이 장수까지 하트를 누를 수 있어요. 링크를 만든 뒤에도 셀렉이 끝나기 전에는 바꿀 수 있어요.<br />링크는 만든 날부터 30일 열려요. 필요하면 30일씩, 오늘부터 최대 90일까지 늘릴 수 있어요.</p>
            <Button className="h-11 rounded-xl px-6 text-[14px]" disabled={busy || !limitOk} onClick={() => run(async () => { await api.createShare(id, limitNum); onCreated?.(); })}>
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
        <StudioInfo linkOpen={!!s} />
      </div>

      <div>
        <h2 className="flex flex-wrap items-baseline justify-between gap-2 text-[18px] font-bold">
          <span className="flex items-center gap-2"><Heart className="size-[18px] text-text-2" aria-hidden />신랑·신부가 고른 사진</span>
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
