"use client";
// ⑦ 전체 확인(2026-12-08 개편, 시안 screens-v4 작업 화면): 왼쪽 미리보기·장면·골라 보기 · 가운데 장면별 격자(2,000장도 가볍게 — 보이는 줄만 그림)/한 장/전후 비교
// · 오른쪽 촬영 정보·이 사진·이 사진만 따로 조정. 키: 화살표 이동 · Enter 한 장 · Esc 격자 · X 제외/다시 넣기 · O 원본 켜고 끄기 · Space 누르고 있으면 원본. DESIGN.md 12절
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Eye, Image as ImageIcon, Layers, ListFilter, Wand2 } from "lucide-react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useHotkeys } from "react-hotkeys-hook";
import { toast } from "sonner";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { DesktopOnly, WorkLayout, WorkNext } from "@/components/app/work-shell";
import { PhotoStage, isTyping, useHoldSpace } from "@/components/app/photo-stage";
import { SliderRow, sign, type SliderDef } from "@/components/app/slider-row";
import { Kbd, LoadError, PanelLabel, PhotoBadge, Segmented } from "@/components/app/bits";
import { PhotoInfo } from "@/components/app/photo-info";
import { api, ApiError, FEATURES, renderUrl, type Photo } from "@/lib/api";
import { useWedding, zoneColor } from "@/lib/hooks";

const GAP = 6, HEADER = 40;
type Row = { kind: "head"; zone: number; n: number } | { kind: "photos"; zone: number; items: Photo[] };
type Filter = "all" | "mine" | "excluded";
type View = "grid" | "one" | "compare";
type Adj = { dx: number; dm: number; dg: number };

const ADJ: (SliderDef & { key: keyof Adj })[] = [
  { key: "dx", label: "밝기", min: -2, max: 2, step: 0.05, fmt: (v) => (v ? sign(v, 2) : "0"), unit: "스톱" },
  { key: "dm", label: "색온도", min: -100, max: 100, step: 5, fmt: (v) => fmtDm(v) },
  { key: "dg", label: "틴트", min: -50, max: 50, step: 1, fmt: (v) => (Math.round(v) ? `${v > 0 ? "마젠타" : "초록"} ${Math.abs(Math.round(v))}` : "0") },
];
function fmtDx(v: number | null | undefined) { return v && Math.abs(v) >= 0.005 ? `${sign(v, 2)} 스톱` : "0"; }
function fmtDm(v: number | null | undefined) { const r = Math.round(v ?? 0); return r ? `${r > 0 ? "따뜻하게" : "차갑게"} ${Math.abs(r)}` : "0"; }

export default function ReviewPage() {
  const { id } = useParams<{ id: string }>();
  const w = useWedding(id);
  const pq = useQuery({
    queryKey: ["photos", id],
    queryFn: async () => {
      // 첫 쪽으로 전체 장수를 알고 나머지 쪽은 한꺼번에 받음(2,500장이면 3번 차례로 → 1번 + 2번 동시에)
      const first = await api.photos(id, { offset: 0, limit: 1000 });
      const rest = await Promise.all(Array.from({ length: Math.max(0, Math.ceil(first.total / 1000) - 1) }, (_, k) => api.photos(id, { offset: (k + 1) * 1000, limit: 1000 })));
      return [first, ...rest].flatMap((r) => r.items);
    },
  });
  // 이 화면에서 바꾼 것(서버 저장 후 즉시 반영): 제외 여부, 따로 조정한 값
  const [ex, setEx] = useState<Record<number, boolean>>({});
  const [adj, setAdj] = useState<Record<number, (Adj & { adjusted: boolean }) | undefined>>({});
  const all = useMemo(() => (pq.data ?? []).map((p) => {
    const a = adj[p.id];
    return { ...p, ...(p.id in ex ? { excluded: ex[p.id] } : {}), ...(a ? { dx: a.dx, dm: a.dm, dg: a.dg, adjusted: a.adjusted } : {}) };
  }), [pq.data, ex, adj]);
  const [filter, setFilter] = useState<Filter>("all");
  const photos = useMemo(() => all.filter((p) => filter === "all" || (filter === "mine" ? p.fixed || p.adjusted : p.excluded)), [all, filter]);

  const scroller = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1000);
  const [thumb, setThumb] = useState(180);
  const [allBefore, setAllBefore] = useState(false);
  const [view, setView] = useState<View>("grid");
  const [selId, setSelId] = useState<number | null>(null);
  const held = useHoldSpace();
  useHotkeys("o", () => setAllBefore((v) => !v));

  useEffect(() => {
    const el = scroller.current; if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth - 32));
    ro.observe(el); return () => ro.disconnect();
  }, [view]);
  const cols = Math.max(2, Math.floor((width + GAP) / (thumb + GAP)));
  const cell = (width - GAP * (cols - 1)) / cols;

  const { rows, flat, zones } = useMemo(() => {
    const byZone = new Map<number, Photo[]>();
    for (const p of photos) { const a = byZone.get(p.zone); if (a) a.push(p); else byZone.set(p.zone, [p]); }
    const rows: Row[] = []; const flat: Photo[] = []; const zones: { zone: number; n: number; row: number }[] = [];
    for (const [zone, ps] of [...byZone.entries()].sort((a, b) => a[0] - b[0])) {
      zones.push({ zone, n: ps.length, row: rows.length });
      rows.push({ kind: "head", zone, n: ps.length });
      for (let k = 0; k < ps.length; k += cols) rows.push({ kind: "photos", zone, items: ps.slice(k, k + cols) });
      flat.push(...ps);
    }
    return { rows, flat, zones };
  }, [photos, cols]);
  const indexOf = useMemo(() => new Map(flat.map((p, k) => [p.id, k])), [flat]);
  const selIdx = selId !== null && indexOf.has(selId) ? indexOf.get(selId)! : 0;
  const sel = flat[selIdx];

  const v = useVirtualizer({
    count: rows.length, getScrollElement: () => scroller.current, overscan: 4,
    estimateSize: (k) => (rows[k].kind === "head" ? HEADER : cell * (2 / 3) + GAP),
  });
  useEffect(() => { v.measure(); }, [cell]);   // eslint-disable-line react-hooks/exhaustive-deps
  // 장면 제목 고정: 맨 위에 보이는 줄의 장면
  const firstRow = rows[v.getVirtualItems().find((vi) => vi.end > (scroller.current?.scrollTop ?? 0) + 1)?.index ?? 0];

  function toggleExclude(p: Photo | undefined) {
    if (!p) return;
    const next = !p.excluded;
    setEx((m) => ({ ...m, [p.id]: next }));
    api.decide(id, p.id, next ? "drop" : null).catch(() => { setEx((m) => ({ ...m, [p.id]: !next })); toast.error("저장하지 못했어요"); });
  }

  // 화살표 이동, Enter 한 장, Esc 격자, X 제외/다시 넣기
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (!flat.length || e.metaKey || e.ctrlKey || isTyping(e)) return;
      const grid = view === "grid";
      const mv: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: grid ? cols : 1, ArrowUp: grid ? -cols : -1 };
      if (e.code in mv) {
        if ((e.target as HTMLElement | null)?.closest?.("[role=slider]")) return;   // 슬라이더를 움직이는 중
        e.preventDefault();
        const n = Math.max(0, Math.min(flat.length - 1, selIdx + mv[e.code]));
        setSelId(flat[n].id);
        const rowIdx = rows.findIndex((r) => r.kind === "photos" && r.items.some((p) => p.id === flat[n].id));
        if (grid && rowIdx >= 0) v.scrollToIndex(rowIdx, { align: "auto" });
      } else if (e.code === "Enter" && grid) { e.preventDefault(); setView("one"); }
      else if (e.code === "Escape" && !grid) setView("grid");
      else if (e.code === "KeyX") {
        e.preventDefault();
        if (!e.repeat) toggleExclude(sel);   // 누르고 있어도 한 장만
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });   // 매번 새로(선택·보기·목록을 그대로 읽음)

  const prog = w.data?.wedding.progress;
  const learned = prog?.learned;
  const counts = { all: all.length, mine: all.filter((p) => p.fixed || p.adjusted).length, excluded: all.filter((p) => p.excluded).length };
  const susN = prog?.suspects ?? 0;

  // 이 사진만 따로 조정: 손을 떼면 저장
  const [draft, setDraft] = useState<{ pid: number; v: Adj } | null>(null);
  const cur: Adj = sel ? (draft && draft.pid === sel.id ? draft.v : { dx: sel.dx ?? 0, dm: sel.dm ?? 0, dg: sel.dg ?? 0 }) : { dx: 0, dm: 0, dg: 0 };
  const canAdjust = !!sel && !!learned && !sel.is_ref;
  async function commitAdj(next: Adj) {
    if (!sel) return;
    const pid = sel.id;
    try {
      await api.adjustPhoto(id, pid, next);
      setAdj((m) => ({ ...m, [pid]: { ...next, adjusted: !sel.fixed } }));
    } catch (x) { toast.error(x instanceof ApiError ? x.message : "저장하지 못했어요"); }
    setDraft(null);
  }
  async function resetAdj() {
    if (!sel) return;
    const pid = sel.id;
    try {
      await api.adjustPhoto(id, pid, { reset: true });
      setAdj((m) => ({ ...m, [pid]: undefined }));
      await pq.refetch();
    } catch (x) { toast.error(x instanceof ApiError ? x.message : "되돌리지 못했어요"); }
  }
  const ver = (p: Photo) => (p.adjusted || adj[p.id] ? `${p.dx},${p.dm},${p.dg}` : undefined);
  const afterUrl = (p: Photo, edge: number) => renderUrl(id, p.id, { mode: "learn", edge, v: ver(p) });
  const beforeUrl = (p: Photo, edge: number) => renderUrl(id, p.id, { mode: "before", edge });

  if (pq.isError) return <LoadError message={pq.error instanceof ApiError ? pq.error.message : undefined} onRetry={() => pq.refetch()} />;

  const left = (
    <div className="space-y-5 p-4">
      <section>
        <PanelLabel icon={Eye}>미리보기</PanelLabel>
        <div className="mt-2 aspect-[3/2] overflow-hidden rounded-md bg-canvas">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {sel && <img src={afterUrl(sel, 600)} alt="" className="size-full object-contain" />}
        </div>
      </section>
      <section>
        <PanelLabel icon={Layers}>장면</PanelLabel>
        <p className="mt-0.5 text-[11.5px] text-text-3">같은 빛에서 찍힌 사진끼리 묶었어요</p>
        <ul className="-mx-2 mt-1.5">
          {zones.map((z) => (
            <li key={z.zone}>
              <button onClick={() => { setView("grid"); requestAnimationFrame(() => v.scrollToIndex(z.row, { align: "start" })); }}
                className={cn("flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] hover:bg-hover", firstRow?.zone === z.zone && view === "grid" && "bg-raised")}>
                <span aria-hidden className="size-2 rounded-full" style={{ background: zoneColor(z.zone) }} />
                <span className="flex-1">장면 {z.zone + 1}</span>
                <span className="text-[12px] text-text-3 tnum">{z.n.toLocaleString("ko-KR")}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <PanelLabel icon={ListFilter}>골라 보기</PanelLabel>
        <ul className="-mx-2 mt-1.5">
          {([["all", "전체"], ["mine", "직접 맞춤 · 따로 조정"], ["excluded", "제외한 사진"]] as const).map(([k, label]) => (
            <li key={k}>
              <button onClick={() => setFilter(k)} aria-pressed={filter === k}
                className={cn("flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[13px] hover:bg-hover", filter === k ? "bg-raised font-medium text-text" : "text-text-2")}>
                <span>{label}</span><span className="text-[12px] text-text-3 tnum">{counts[k].toLocaleString("ko-KR")}</span>
              </button>
            </li>
          ))}
          {FEATURES.blurSuspects && susN > 0 && (   // 판정이 틀릴 때가 많아 기능 스위치로만 보임(2026-11-23)
            <li>
              <Link href={`/w/${id}/select`} className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[13px] text-text-2 hover:bg-hover">
                <span>흔들린 것 같은 사진</span><span className="text-[12px] text-text-3 tnum">{susN.toLocaleString("ko-KR")}</span>
              </Link>
            </li>
          )}
        </ul>
      </section>
    </div>
  );

  const toolbar = (
    <>
      <Segmented ariaLabel="보기" value={view} onChange={setView}
        options={[{ value: "grid", label: "격자" }, { value: "one", label: "한 장" }, { value: "compare", label: "전후 비교" }]} />
      <span className="text-text-3">찍은 순서대로</span>
      <span className="flex-1" />
      <button onClick={() => setAllBefore((x) => !x)} aria-pressed={allBefore}
        className={cn("flex h-7 items-center gap-1.5 rounded-md px-2 hover:bg-hover", allBefore ? "bg-raised text-text" : "text-text-2")}>
        모두 원본으로 <Kbd>O</Kbd>
      </button>
      <span className="flex items-center gap-1.5 text-text-3">누르고 있으면 원본 <Kbd>Space</Kbd></span>
      {view === "grid" && (
        <label className="flex items-center gap-2 text-text-3">
          <span className="sr-only">썸네일 크기</span>
          <span aria-hidden className="size-2.5 rounded-[2px] border border-line-strong" />
          <input type="range" min={110} max={320} step={10} value={thumb} onChange={(e) => setThumb(Number(e.target.value))} aria-label="썸네일 크기"
            className="h-1 w-24 cursor-pointer accent-[var(--text)]" />
          <span aria-hidden className="size-3.5 rounded-[3px] border border-line-strong" />
        </label>
      )}
    </>
  );

  const grid = (
    <div ref={scroller} className="h-full overflow-y-auto px-4 pb-6" tabIndex={-1}>
      {firstRow && (
        <div className="sticky top-0 z-10 -mx-4 flex h-10 items-center gap-2 bg-canvas/90 px-4 text-[13px] font-semibold text-on-canvas backdrop-blur-sm">
          <span aria-hidden className="size-2.5 rounded-full" style={{ background: zoneColor(firstRow.zone) }} />장면 {firstRow.zone + 1}
          <span className="font-normal text-on-canvas-2 tnum">{(zones.find((z) => z.zone === firstRow.zone)?.n ?? 0).toLocaleString("ko-KR")}장</span>
        </div>
      )}
      <div style={{ height: v.getTotalSize(), position: "relative", marginTop: -HEADER }}>
        {v.getVirtualItems().map((vi) => {
          const r = rows[vi.index];
          return (
            <div key={vi.key} className="absolute left-0 w-full" style={{ top: vi.start, height: vi.size }}>
              {r.kind === "head" ? (
                <div className="flex h-full items-end gap-2 pb-2 text-[13px] font-semibold text-on-canvas">
                  <span aria-hidden className="size-2.5 rounded-full" style={{ background: zoneColor(r.zone) }} />장면 {r.zone + 1}
                  <span className="font-normal text-on-canvas-2 tnum">{r.n.toLocaleString("ko-KR")}장</span>
                </div>
              ) : (
                <div className="flex" style={{ gap: GAP }}>
                  {r.items.map((p) => {
                    const k = indexOf.get(p.id)!;
                    const before = allBefore || (held && k === selIdx);
                    return (
                      <button key={p.id} onClick={() => setSelId(p.id)} onDoubleClick={() => { setSelId(p.id); setView("one"); }}
                        className={cn("relative shrink-0 overflow-hidden rounded-[5px] bg-[color-mix(in_oklch,var(--canvas),white_6%)] outline-2 outline-offset-2",
                          k === selIdx ? "outline-text" : "outline-transparent")}
                        style={{ width: cell, height: cell * (2 / 3) }}
                        aria-label={`${p.name}${p.is_ref ? " · 기준 사진" : ""}${p.fixed || p.adjusted ? " · 직접 맞춤" : ""}${p.excluded ? " · 제외됨" : ""}`}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img loading="lazy" decoding="async" src={before ? beforeUrl(p, 400) : afterUrl(p, 400)} alt=""
                          className={cn("h-full w-full object-cover", p.excluded && "opacity-30")} />
                        <span className="absolute left-1.5 top-1.5 flex gap-1">
                          {p.is_ref && <PhotoBadge kind="ref" />}
                          {(p.fixed || p.adjusted) && !p.is_ref && <PhotoBadge kind="fixed" />}
                          {p.suspect && FEATURES.blurSuspects && <PhotoBadge kind="shaky" />}
                          {p.excluded && <PhotoBadge kind="excluded" />}
                        </span>
                        {before && <span className="absolute bottom-1.5 left-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10.5px] text-white">원본</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {!flat.length && pq.isLoading && <p role="status" className="pt-16 text-center text-sm text-on-canvas-2">사진을 불러오는 중…</p>}
      {!flat.length && pq.data && (
        <p className="pt-16 text-center text-sm text-on-canvas-2">{filter === "excluded" ? "제외한 사진이 없어요." : filter === "mine" ? "직접 맞추거나 따로 조정한 사진이 없어요." : "사진이 없어요."}</p>
      )}
    </div>
  );

  const center = (
    <div className="flex h-full flex-col">
      {learned === false && (
        <div className="shrink-0 border-b border-line bg-raised px-4 py-2 text-[13px] text-warn-fg">
          아직 나머지 사진에 적용하지 않았어요. <Link className="font-medium underline" href={`/w/${id}/fixes`}>직접 맞추기 화면</Link>에서 적용해 주세요.
        </div>
      )}
      <div className="relative min-h-0 flex-1">
        {view === "grid" ? grid : sel && (view === "one" ? (
          <PhotoStage key={sel.id} src={afterUrl(sel, 1600)} beforeSrc={beforeUrl(sel, 1600)} showBefore={held || allBefore} label={sel.name} caption={<PhotoInfo id={id} name={sel.name} />} />
        ) : (
          <div className="grid h-full grid-cols-2">
            <div className="relative min-w-0 border-r border-line/60">
              <PhotoStage key={`b${sel.id}`} src={beforeUrl(sel, 1600)} label="카메라 원본" caption={<PhotoInfo id={id} name={sel.name} />} />
              <span className="pointer-events-none absolute left-4 top-4 rounded bg-black/70 px-2 py-1 text-xs font-semibold text-white">카메라 원본</span>
            </div>
            <div className="relative min-w-0">
              <PhotoStage key={`a${sel.id}`} src={afterUrl(sel, 1600)} label="보정 후" caption={<PhotoInfo id={id} name={sel.name} />} />
              <span className="pointer-events-none absolute left-4 top-4 rounded bg-black/70 px-2 py-1 text-xs font-semibold text-white">보정 후</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const state = !sel ? "" : sel.excluded ? "제외됨" : sel.is_ref ? "기준 사진" : sel.fixed ? "직접 맞춤 ✓" : sel.adjusted ? "따로 조정함 ✓" : "자동";
  const right = (
    <div className="space-y-5 p-4">
      {sel && (
        <section>
          <PanelLabel icon={ImageIcon}>이 사진</PanelLabel>
          <dl className="mt-2 space-y-1.5 text-[12.5px]">
            <div className="flex justify-between gap-3"><dt className="text-text-3">파일</dt><dd className="truncate">{sel.name}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-text-3">장면</dt>
              <dd className="flex items-center gap-1.5"><span aria-hidden className="size-2 rounded-full" style={{ background: zoneColor(sel.zone) }} />장면 {sel.zone + 1}</dd></div>
            {!sel.is_ref && learned && !sel.adjusted && !sel.fixed && (
              <>
                <div className="flex justify-between gap-3"><dt className="text-text-3">자동으로 맞춘 밝기</dt><dd className="tnum">{fmtDx(sel.dx)}</dd></div>
                <div className="flex justify-between gap-3"><dt className="text-text-3">자동으로 맞춘 색온도</dt><dd className="tnum">{fmtDm(sel.dm)}</dd></div>
              </>
            )}
            <div className="flex justify-between gap-3"><dt className="text-text-3">상태</dt>
              <dd className={cn(state.includes("✓") && "text-success-fg", sel.excluded && "text-text-3")}>{state}</dd></div>
          </dl>
          <button onClick={() => toggleExclude(sel)} className="mt-3 flex w-full items-center justify-between rounded-lg border border-line px-3 py-2 text-left text-[13px] text-text-2 hover:bg-hover hover:text-text">
            <span>{sel.excluded ? "다시 넣기" : "이 사진 제외(다운로드에서 빠짐)"}</span><Kbd>X</Kbd>
          </button>
        </section>
      )}
      {sel && (
        <section>
          <PanelLabel icon={Wand2}>이 사진만 따로 조정</PanelLabel>
          {!learned ? <p className="mt-2 text-[12px] text-text-3">나머지 사진에 적용한 뒤에 조정할 수 있어요.</p>
            : sel.is_ref ? <p className="mt-2 text-[12px] text-text-3">기준 사진은 <Link href={`/w/${id}/reference`} className="underline">기준 사진 화면</Link>에서 보정해요.</p>
            : (
              <>
                <div className="mt-1">
                  {ADJ.map((d) => (
                    <SliderRow key={d.key} def={d} value={cur[d.key]} reset={0}
                      onChange={(x) => canAdjust && setDraft({ pid: sel.id, v: { ...cur, [d.key]: x } })}
                      onCommit={(v) => {
                        if (!canAdjust) return;
                        const dv = v !== undefined ? { ...cur, [d.key]: v } : draft && draft.pid === sel.id ? draft.v : null;
                        if (dv) commitAdj(dv);
                      }} />
                  ))}
                </div>
                <p className="mt-2 text-[11.5px] leading-snug text-text-3">여기서 바꾼 사진은 나중에 전체 적용을 다시 해도 그대로 남아요.</p>
                {sel.adjusted && (
                  <button onClick={resetAdj} className="mt-2 text-[12px] text-text-2 underline underline-offset-2 hover:text-text">자동 값으로 되돌리기</button>
                )}
              </>
            )}
        </section>
      )}
    </div>
  );

  const status = (
    <>
      <span>{photos.length.toLocaleString("ko-KR")}장{filter !== "all" ? ` / 전체 ${all.length.toLocaleString("ko-KR")}장` : ""}</span>
      {sel && <span>{selIdx + 1}번째 · {sel.name}</span>}
      {counts.excluded > 0 && <span>제외 {counts.excluded.toLocaleString("ko-KR")}장(다운로드에서 빠짐)</span>}
      <span className="flex items-center gap-1"><Kbd>X</Kbd> 제외 / 다시 넣기 · <Kbd>Enter</Kbd> 한 장 · <Kbd>Esc</Kbd> 격자</span>
    </>
  );

  return (
    <DesktopOnly>
      <WorkNext>
        <Button className="h-8 rounded-lg px-3.5 text-[13px]" render={<Link href={`/w/${id}/download`} />} nativeButton={false}>다음: 다운로드 →</Button>
      </WorkNext>
      <WorkLayout left={left} toolbar={toolbar} center={center} right={right} status={status} />
    </DesktopOnly>
  );
}
