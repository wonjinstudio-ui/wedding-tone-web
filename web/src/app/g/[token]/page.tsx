"use client";
// 신랑·신부 링크(2026-12-08, 28번 배울 점 4). 로그인 없음: 링크 + PIN 4자리.
// 보기(격자·크게 보기) · 받기(한 장·전체 ZIP) · 고르기(하트) · 메모 → 작가 다운로드 화면의 '정밀 보정 요청'으로 모임.
// 휴대폰에서 주로 열림. 사진 위에는 색 면을 덮지 않고 모서리의 작은 하트만(DESIGN.md 2절 2).
import { useParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Download, Heart, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Logo } from "@/components/app/bits";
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
  useEffect(() => { if (g) document.title = `${g.title} · 사진`; }, [g]);

  const list = useMemo(() => (g ? (onlyPicked ? g.photos.filter((p) => p.picked) : g.photos) : []), [g, onlyPicked]);
  const pickedN = g?.photos.filter((p) => p.picked).length ?? 0;

  async function save(name: string, v: { picked?: boolean; note?: string }) {
    if (!g) return;
    const prev = g;
    qc.setQueryData<Gallery>(key, { ...g, photos: g.photos.map((p) => (p.name === name ? { ...p, ...v } : p)) });     // 바로 보이게
    try { await api.galleryPick(token, name, v); }
    catch (x) { qc.setQueryData(key, prev); alert(x instanceof ApiError ? x.message : "저장하지 못했어요. 다시 시도해 주세요"); }
  }

  if (state === "loading") return <Shell><Loader2 className="mx-auto mt-24 size-6 animate-spin text-text-3" /></Shell>;
  if (state === "gone") return <Shell><p className="mx-auto mt-24 max-w-sm text-center text-text-2">{msg}</p></Shell>;
  if (state === "pin") return <Shell><PinForm token={token} onOk={load} /></Shell>;
  if (!g) return null;

  return (
    <Shell>
      <section className="mx-auto max-w-[1280px] px-4 pb-4 pt-2 sm:px-6">
        <h1 className="font-display text-[28px] leading-tight tracking-[-0.02em] sm:text-[34px]">{g.title}</h1>
        <p className="mt-2 text-sm text-text-2">
          {g.photographer ? `${g.photographer} 작가 · ` : ""}사진 {fmt.n(g.photos.length)}장 · {fmt.date(g.delete_at)}까지 볼 수 있어요
        </p>
        <p className="mt-3 max-w-[60ch] text-sm leading-relaxed text-text-2">
          마음에 드는 사진에 하트를 누르고, 고쳐 줬으면 하는 점은 사진을 열어 메모로 남겨 주세요. 작가님 화면에 바로 모여요.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button className="h-10 rounded-xl" render={<a href={`/api/g/${token}/zip`} />} nativeButton={false}><Download />전체 받기 (ZIP)</Button>
          <Button variant={onlyPicked ? "default" : "secondary"} className="h-10 rounded-xl" onClick={() => setOnlyPicked(!onlyPicked)} aria-pressed={onlyPicked}>
            <Heart className={cn(onlyPicked && "fill-current")} />하트만 보기 {fmt.n(pickedN)}
          </Button>
        </div>
      </section>
      <ul className="mx-auto grid max-w-[1280px] grid-cols-2 gap-1.5 px-4 pb-16 sm:grid-cols-3 sm:px-6 lg:grid-cols-4 xl:grid-cols-5">
        {list.map((p, i) => (
          <li key={p.name} className="relative">
            <button className="block w-full overflow-hidden rounded-md bg-raised" style={{ aspectRatio: "3 / 2" }} onClick={() => setOpen(i)} aria-label={`${p.name} 크게 보기`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={galleryPhotoUrl(token, p.name)} alt="" loading="lazy" className="size-full object-cover" />
            </button>
            <HeartButton on={p.picked} onClick={() => save(p.name, { picked: !p.picked })} className="absolute right-1.5 top-1.5" />
            {p.note && <span className="absolute bottom-1.5 left-1.5 rounded-full bg-black/55 px-2 py-0.5 text-[11px] text-white">메모</span>}
          </li>
        ))}
        {onlyPicked && list.length === 0 && <li className="col-span-full py-16 text-center text-sm text-text-3">아직 하트를 누른 사진이 없어요.</li>}
      </ul>
      {open !== null && list[open] && (
        <Viewer key={list[open].name} token={token} list={list} index={open} onIndex={setOpen} onClose={() => setOpen(null)} onSave={save} />
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="theme-light min-h-screen bg-bg">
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
    <form onSubmit={submit} className="mx-auto mt-16 w-full max-w-[340px] rounded-3xl bg-panel p-8 shadow-soft">
      <h1 className="font-display text-[24px]">사진 보기</h1>
      <p className="mt-2 text-sm text-text-2">작가님이 링크와 함께 보낸 숫자 4자리를 입력해 주세요.</p>
      <Input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" autoComplete="one-time-code"
        aria-label="PIN 4자리" className="mt-6 h-14 rounded-xl text-center text-[24px] tracking-[0.5em] tnum" autoFocus />
      {err && <p role="alert" className="mt-3 text-sm text-danger-fg">{err}</p>}
      <Button type="submit" className="mt-5 h-12 w-full rounded-xl text-[15px]" disabled={busy || pin.length !== 4}>
        {busy ? <Loader2 className="animate-spin" /> : null}열기
      </Button>
    </form>
  );
}

function HeartButton({ on, onClick, className }: { on: boolean; onClick: () => void; className?: string }) {
  return (
    <button onClick={onClick} aria-pressed={on} aria-label={on ? "하트 빼기" : "하트"}
      className={cn("grid size-9 place-items-center rounded-full bg-black/40 text-white backdrop-blur-sm transition hover:bg-black/55", className)}>
      <Heart className={cn("size-[18px]", on && "fill-current")} />
    </button>
  );
}

/** 크게 보기: ←→ 넘기기, Esc 닫기, 하트·메모·한 장 받기 */
function Viewer({ token, list, index, onIndex, onClose, onSave }: {
  token: string; list: Pick[]; index: number; onIndex: (i: number) => void; onClose: () => void;
  onSave: (name: string, v: { picked?: boolean; note?: string }) => Promise<void>;
}) {
  const p = list[index];
  const [note, setNote] = useState(p.note);
  const [saved, setSaved] = useState(false);
  const typing = useRef(false);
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
    if (note.trim() === p.note) return;
    await onSave(p.name, { note: note.trim() });
    setSaved(true);
  }
  return (
    <div role="dialog" aria-modal="true" aria-label={p.name} className="fixed inset-0 z-50 flex flex-col bg-[oklch(0.16_0_0)] text-white">
      <div className="flex h-14 shrink-0 items-center justify-between px-3">
        <span className="truncate text-sm text-white/70 tnum">{p.name} · {index + 1} / {list.length}</span>
        <button onClick={onClose} aria-label="닫기" className="grid size-10 place-items-center rounded-full hover:bg-white/10"><X /></button>
      </div>
      <div className="relative min-h-0 flex-1">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img key={p.name} src={galleryPhotoUrl(token, p.name, "full")} alt={p.name} className="absolute inset-0 size-full object-contain" />
        {index > 0 && <button onClick={() => onIndex(index - 1)} aria-label="이전 사진" className="absolute left-2 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/40 hover:bg-black/60"><ChevronLeft /></button>}
        {index < list.length - 1 && <button onClick={() => onIndex(index + 1)} aria-label="다음 사진" className="absolute right-2 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/40 hover:bg-black/60"><ChevronRight /></button>}
      </div>
      <div className="mx-auto flex w-full max-w-[760px] shrink-0 flex-wrap items-start gap-2 px-3 py-3">
        <HeartButton on={p.picked} onClick={() => onSave(p.name, { picked: !p.picked })} className="size-11 bg-white/10" />
        <textarea value={note} maxLength={500} rows={1} placeholder="메모 (예: 얼굴을 조금 밝게)"
          onFocus={() => { typing.current = true; }} onBlur={() => { typing.current = false; saveNote(); }}
          onChange={(e) => { setNote(e.target.value); setSaved(false); }}
          className="min-h-11 min-w-0 flex-1 resize-none rounded-xl bg-white/10 px-3 py-2.5 text-sm text-white placeholder:text-white/45 focus:outline-none focus:ring-2 focus:ring-white/40" />
        <a href={galleryPhotoUrl(token, p.name, "full", true)} aria-label="이 사진 받기" className="grid size-11 place-items-center rounded-full bg-white/10 hover:bg-white/20"><Download className="size-5" /></a>
        {saved && <span className="basis-full text-xs text-white/60">메모를 저장했어요</span>}
      </div>
    </div>
  );
}
