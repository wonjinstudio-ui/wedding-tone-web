"use client";
// 신랑·신부 링크(2026-12-08, 28번 배울 점 4). 로그인 없음: 링크 + 비밀번호 4자리.
// 보기(격자·크게 보기) · 받기(한 장·전체 ZIP) · 고르기(하트) · 메모 → 작가 다운로드 화면의 '신랑·신부가 고른 사진'으로 모임.
// 셀렉(설계 5절): 작가가 정한 장수까지 하트, '다 골랐어요'로 보내면 하트·메모는 읽기만. 보기·받기는 그대로.
// 휴대폰에서 주로 열림. 사진 위에는 색 면을 덮지 않고 모서리의 작은 하트만(DESIGN.md 2절 2).
import { useParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Download, Heart, Loader2, Mail, Phone, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Logo } from "@/components/app/bits";
import { useConfirm } from "@/components/app/confirm";
import { api, ApiError, fmt, galleryPhotoUrl, type Gallery, type Pick } from "@/lib/api";
import { cn } from "@/lib/utils";

export default function GalleryPage() {
  const { token } = useParams<{ token: string }>();
  const qc = useQueryClient();
  const key = ["gallery", token];
  const q = useQuery({ queryKey: key, queryFn: () => api.gallery(token), retry: false, refetchOnWindowFocus: false });
  const g: Gallery | undefined = q.data;
  const state = q.isPending ? "loading" : g ? "ok" : q.error instanceof ApiError && q.error.status === 401 ? "pin" : "gone";
  const msg = q.error instanceof ApiError ? q.error.message : "잠시 뒤에 다시 열어 주세요";
  const [onlyPicked, setOnlyPicked] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const load = () => qc.invalidateQueries({ queryKey: key });
  useEffect(() => { document.title = g ? `${g.title} · 사진` : "사진 보기"; }, [g]);

  const list = useMemo(() => (g ? (onlyPicked ? g.photos.filter((p) => p.picked) : g.photos) : []), [g, onlyPicked]);
  const pickedN = g?.photos.filter((p) => p.picked).length ?? 0;
  const locked = !!g?.submitted_at;
  const limit = g?.limit ?? null;   // null: 장수 정하기 전에 만든 옛 링크(제한 없음)
  const [sending, setSending] = useState(false);
  const [ask, confirmEl] = useConfirm();

  // 빠르게 여러 번 눌러도 서로 덮어쓰지 않게: 늘 지금 캐시에서 계산하고, 실패하면 그 사진의 바꾼 값만 되돌림
  async function save(name: string, v: { picked?: boolean; note?: string }) {
    const cur = qc.getQueryData<Gallery>(key);
    if (!cur) return;
    if (cur.submitted_at) { toast("작가님께 이미 보냈어요. 바꾸려면 작가님께 말씀해 주세요"); return; }
    const n = cur.photos.filter((p) => p.picked).length;
    if (v.picked && cur.limit != null && n >= cur.limit) { toast(`${fmt.n(cur.limit)}장까지 고를 수 있어요. 다른 사진의 하트를 빼고 골라 주세요`); return; }
    const before = cur.photos.find((p) => p.name === name);
    if (!before) return;
    const patch = (fn: (p: Pick) => Pick) =>
      qc.setQueryData<Gallery>(key, (old) => old && { ...old, photos: old.photos.map((p) => (p.name === name ? fn(p) : p)) });
    patch((p) => ({ ...p, ...v }));     // 바로 보이게
    try { await api.galleryPick(token, name, v); }
    catch (x) {
      patch((p) => ({ ...p, ...("picked" in v ? { picked: before.picked } : {}), ...("note" in v ? { note: before.note } : {}) }));
      toast.error(x instanceof ApiError ? x.message : "저장하지 못했어요. 다시 시도해 주세요");
    }
  }

  async function send() {
    if (!g || !pickedN) return;
    const ok = await ask({
      title: limit != null && pickedN < limit ? `${fmt.n(limit)}장 중 ${fmt.n(pickedN)}장을 골랐어요. 이대로 보낼까요?` : `${fmt.n(pickedN)}장을 작가님께 보낼까요?`,
      body: "보낸 뒤에는 하트와 메모를 바꿀 수 없어요. 바꾸려면 작가님께 말씀해 주세요.",
      ok: "작가님께 보내기", cancel: "더 고를래요",
    });
    if (!ok) return;
    setSending(true);
    try { const r = await api.gallerySubmit(token); qc.setQueryData<Gallery>(key, { ...g, submitted_at: r.submitted_at, picked: pickedN }); toast("작가님께 보냈어요"); }
    catch (x) { toast.error(x instanceof ApiError ? x.message : "보내지 못했어요. 다시 시도해 주세요"); }
    setSending(false);
  }

  if (state === "loading") return <Shell><Loader2 className="mx-auto mt-24 size-6 animate-spin text-text-3" /></Shell>;
  if (state === "gone") return <Shell><p className="mx-auto mt-24 max-w-sm text-center text-text-2">{msg}</p></Shell>;
  if (state === "pin") return <Shell><PinForm token={token} onOk={load} /></Shell>;
  if (!g) return null;

  return (
    <Shell>
      <section className="mx-auto max-w-[1280px] px-4 pb-4 pt-2 sm:px-6">
        <h1 className="text-[26px] font-bold leading-tight tracking-[-0.02em] sm:text-[34px]">{g.title}</h1>
        <p className="mt-2 text-sm text-text-2">
          {g.studio?.name ? `${g.studio.name} · ` : g.photographer ? `${g.photographer} 작가 · ` : ""}사진 {fmt.n(g.photos.length)}장 · {fmt.date(g.until ?? g.delete_at)}까지 볼 수 있어요
        </p>
        {/* 작가 정보(2026-12-09): 작가가 '보이기'를 켰을 때만, 누르면 바로 전화·메일 */}
        {(g.studio?.phone || g.studio?.email) && (
          <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-text-2">
            <span className="text-text-3">작가님 연락처</span>
            {g.studio.phone && <a href={`tel:${g.studio.phone.replace(/[^0-9+]/g, "")}`} className="flex items-center gap-1.5 tnum hover:text-text"><Phone className="size-3.5" />{g.studio.phone}</a>}
            {g.studio.email && <a href={`mailto:${g.studio.email}`} className="flex items-center gap-1.5 hover:text-text"><Mail className="size-3.5" />{g.studio.email}</a>}
          </p>
        )}
        <p className="mt-3 max-w-[60ch] text-sm leading-relaxed text-text-2">
          {locked ? "고른 사진을 작가님께 보냈어요. 사진 보기와 받기는 그대로 할 수 있어요."
            : `마음에 드는 사진${limit != null ? ` ${fmt.n(limit)}장` : ""}에 하트를 누르고, 고쳐 줬으면 하는 점은 사진을 열어 메모로 남겨 주세요. 다 고르면 '다 골랐어요'를 눌러 주세요.`}
        </p>
        {/* 지금 할 일(고르기)이 먼저, 전체 받기(큰 ZIP)는 뒤에 덜 눈에 띄게 — 2026-12-08 사용성 시험 */}
        <div className="mt-5 flex flex-wrap gap-2">
          <Button variant={onlyPicked ? "default" : "secondary"} className="h-10 rounded-xl" onClick={() => setOnlyPicked(!onlyPicked)} aria-pressed={onlyPicked}>
            <Heart className={cn(onlyPicked && "fill-current")} />하트만 보기 {fmt.n(pickedN)}
          </Button>
          {g.zip_until && <Button variant="ghost" className="h-10 rounded-xl text-text-2" render={<a href={`/api/g/${token}/zip`} />} nativeButton={false}><Download />전체 받기 (ZIP)</Button>}
        </div>
      </section>
      <div className="sticky top-0 z-20 border-y border-line bg-bg/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1280px] items-center gap-3 px-4 sm:px-6">
          {locked ? (
            <p className="flex items-center gap-2 text-sm font-semibold"><span className="size-2 rounded-full bg-success-fg" aria-hidden />{fmt.date(g.submitted_at!)}에 작가님께 보냈어요 · {fmt.n(pickedN)}장</p>
          ) : (
            <>
              <p className="text-[15px] font-semibold tnum" aria-live="polite">
                {limit != null ? <>{fmt.n(pickedN)} <span className="font-normal text-text-3">/ {fmt.n(limit)}장 골랐어요</span></> : <>{fmt.n(pickedN)}<span className="font-normal text-text-3">장 골랐어요</span></>}
              </p>
              <span className="flex-1" />
              <Button className="h-10 rounded-xl px-5" disabled={!pickedN || sending} onClick={send}>
                {sending ? <Loader2 className="animate-spin" /> : null}다 골랐어요
              </Button>
            </>
          )}
        </div>
      </div>
      <ul className="mx-auto mt-3 grid max-w-[1280px] grid-cols-2 gap-1.5 px-4 pb-16 sm:grid-cols-3 sm:px-6 lg:grid-cols-4 xl:grid-cols-5">
        {list.map((p, i) => (
          <li key={p.name} className="relative">
            <button className="block w-full overflow-hidden rounded-md bg-raised" style={{ aspectRatio: "3 / 2" }} onClick={() => setOpen(i)} aria-label={`${p.name} 크게 보기`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={galleryPhotoUrl(token, p.name)} alt="" loading="lazy" className="size-full object-cover" />
            </button>
            {(!locked || p.picked) && <HeartButton on={p.picked} disabled={locked} onClick={() => save(p.name, { picked: !p.picked })} className="absolute right-1.5 top-1.5" />}
            {p.note && <span className="absolute bottom-1.5 left-1.5 rounded-full bg-black/55 px-2 py-0.5 text-[11px] text-white">메모</span>}
          </li>
        ))}
        {onlyPicked && list.length === 0 && <li className="col-span-full py-16 text-center text-sm text-text-3">아직 하트를 누른 사진이 없어요.</li>}
      </ul>
      {open !== null && list[open] && (
        <Viewer key={list[open].name} token={token} list={list} index={open} onIndex={setOpen} onClose={() => setOpen(null)} onSave={save} locked={locked} />
      )}
      {confirmEl}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-bg">
      <header className="mx-auto flex h-14 max-w-[1280px] items-center px-4 sm:px-6"><Logo /></header>
      {children}
    </div>
  );
}

function PinForm({ token, onOk }: { token: string; onOk: () => void }) {
  const [pin, setPin] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr(null);
    try { await api.galleryUnlock(token, pin); onOk(); }
    catch (x) { setErr(x instanceof ApiError ? x.message : "잠시 뒤에 다시 시도해 주세요"); }
    setBusy(false);
  }
  return (
    <form onSubmit={submit} className="mx-auto mt-16 w-full max-w-[340px] rounded-[18px] bg-panel p-8 shadow-card">
      <h1 className="text-[24px] font-bold">사진 보기</h1>
      <p className="mt-2 text-sm text-text-2">작가님이 링크와 함께 보낸 비밀번호 4자리를 입력해 주세요.</p>
      <Input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" maxLength={4} autoComplete="one-time-code"
        aria-label="비밀번호 4자리" className="mt-6 h-14 rounded-xl text-center text-[24px] tracking-[0.5em] tnum" autoFocus />
      {err && <p role="alert" className="mt-3 text-sm text-danger-fg">{err}</p>}
      <Button type="submit" className="mt-5 h-12 w-full rounded-xl text-[15px]" disabled={busy || pin.length !== 4}>
        {busy ? <Loader2 className="animate-spin" /> : null}열기
      </Button>
    </form>
  );
}

function HeartButton({ on, onClick, className, disabled }: { on: boolean; onClick: () => void; className?: string; disabled?: boolean }) {
  return (
    <button onClick={onClick} aria-pressed={on} aria-label={on ? "하트 취소" : "하트"} aria-disabled={disabled || undefined}
      // 누른 하트는 흰 바탕 + 빨간 하트(흰 하트끼리는 눌렀는지 구분이 약했음, 2026-12-08 사용성 시험)
      className={cn("grid size-9 place-items-center rounded-full backdrop-blur-sm transition", on ? "bg-white text-[oklch(60%_0.22_22)]" : "bg-black/40 text-white", !disabled && !on && "hover:bg-black/55", className)}>
      <Heart className={cn("size-[18px]", on && "fill-current")} />
    </button>
  );
}

/** 크게 보기: ←→ 넘기기, Esc 닫기, 하트·메모·한 장 받기 */
function Viewer({ token, list, index, onIndex, onClose, onSave, locked }: {
  token: string; list: Pick[]; index: number; onIndex: (i: number) => void; onClose: () => void; locked: boolean;
  onSave: (name: string, v: { picked?: boolean; note?: string }) => Promise<void>;
}) {
  const p = list[index];
  const [note, setNote] = useState(p.note);
  const [saved, setSaved] = useState<"idle" | "saving" | "saved">("idle");
  const typing = useRef(false);
  // 휴대폰: 옆으로 밀어 넘기기(가로로 50px 넘게, 세로보다 많이 움직였을 때만)
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => { const t = e.touches[0]; touch.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null; };
  const onTouchEnd = (e: React.TouchEvent) => {
    const s = touch.current; touch.current = null;
    if (!s) return;
    const t = e.changedTouches[0]; const dx = t.clientX - s.x, dy = t.clientY - s.y;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx < 0 && index < list.length - 1) onIndex(index + 1);
    else if (dx > 0 && index > 0) onIndex(index - 1);
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (typing.current) return;
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight" && index < list.length - 1) onIndex(index + 1);
      else if (e.key === "ArrowLeft" && index > 0) onIndex(index - 1);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [index, list.length, onClose, onIndex]);
  async function saveNote() {
    if (locked || note.trim() === p.note) return;
    setSaved("saving");
    await onSave(p.name, { note: note.trim() });
    setSaved("saved");
  }
  // 쓰다가 1초 멈추면 저장(칸을 벗어나야만 저장돼 '저장됨'을 못 보고 넘어갔음, 2026-12-08)
  const saveRef = useRef(saveNote);
  useEffect(() => { saveRef.current = saveNote; });
  useEffect(() => {
    if (locked || note.trim() === p.note) return;
    const t = setTimeout(() => { void saveRef.current(); }, 1000);
    return () => clearTimeout(t);
  }, [note, p.note, locked]);
  return (
    <div role="dialog" aria-modal="true" aria-label={p.name} className="fixed inset-0 z-50 flex flex-col bg-[oklch(0.16_0_0)] text-white">
      <div className="flex h-14 shrink-0 items-center justify-between px-3">
        <span className="truncate text-sm text-white/70 tnum">{p.name} · {index + 1} / {list.length}</span>
        <button onClick={onClose} aria-label="닫기" className="grid size-10 place-items-center rounded-full hover:bg-white/10"><X /></button>
      </div>
      <div className="relative min-h-0 flex-1 touch-pan-y" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img key={p.name} src={galleryPhotoUrl(token, p.name, "full")} alt={p.name} className="absolute inset-0 size-full object-contain" />
        {index > 0 && <button onClick={() => onIndex(index - 1)} aria-label="이전 사진" className="absolute left-2 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/40 hover:bg-black/60"><ChevronLeft /></button>}
        {index < list.length - 1 && <button onClick={() => onIndex(index + 1)} aria-label="다음 사진" className="absolute right-2 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/40 hover:bg-black/60"><ChevronRight /></button>}
      </div>
      <div className="mx-auto flex w-full max-w-[760px] shrink-0 flex-wrap items-start gap-2 px-3 py-3">
        <HeartButton on={p.picked} disabled={locked} onClick={() => onSave(p.name, { picked: !p.picked })} className="size-11 bg-white/10" />
        <textarea value={note} maxLength={500} rows={1} placeholder={locked ? "메모 없음" : "작가님께 메모 (예: 얼굴을 조금 밝게)"} readOnly={locked}
          onFocus={() => { typing.current = true; }} onBlur={() => { typing.current = false; saveNote(); }}
          onChange={(e) => { setNote(e.target.value); setSaved("idle"); }}
          className="min-h-11 min-w-0 flex-1 resize-none rounded-xl bg-white/10 px-3 py-2.5 text-md text-white placeholder:text-white/45 focus:outline-none focus:ring-2 focus:ring-white/40" />
        <a href={galleryPhotoUrl(token, p.name, "full", true)} aria-label="이 사진 받기" className="grid size-11 place-items-center rounded-full bg-white/10 hover:bg-white/20"><Download className="size-5" /></a>
        {saved !== "idle" && <span role="status" className="basis-full text-xs text-white/60">{saved === "saving" ? "메모 저장 중…" : "메모를 저장했어요 ✓"}</span>}
      </div>
    </div>
  );
}
