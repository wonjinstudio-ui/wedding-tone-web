"use client";
// ⑥ 직접 맞추기 40~50장(장면이 많을수록 늘고 최대 50장, tonefix.MAX_PER_WEDDING): 키보드로 밝기·색온도·틴트만. 프로토타입(tonefix.py)과 같은 키. DESIGN.md 9절
// 2026-12-08 개편(설계 3-3): 가운데 기준 사진 | 지금 사진 나란히 · 오른쪽 값 3개 · 아래 필름스트립(직접 맞춘 사진에 '맞춤' 배지)
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Image as ImageIcon, Loader2, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { DesktopOnly, WorkLayout, WorkNext } from "@/components/app/work-shell";
import { PendingBadge, PhotoStage, isTyping, useHoldSpace } from "@/components/app/photo-stage";
import { SliderRow, sign, type SliderDef } from "@/components/app/slider-row";
import { Kbd, LoadError, PanelLabel, PhotoBadge } from "@/components/app/bits";
import Link from "next/link";
import { api, ApiError, renderUrl, type FixItem } from "@/lib/api";
import { prefetchImage, usePreview } from "@/lib/preview";
import { useUndo, useUndoKeyLabel } from "@/lib/use-undo";
import { usePrefs, useWedding, zoneColor } from "@/lib/hooks";

export default function FixesPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const fq = useQuery({ queryKey: ["fixes", id], queryFn: () => api.fixes(id) });
  // 위 단계 막대로 기준 사진을 다 저장하기 전에 들어올 수 있음 → 막지 않고 한 줄로 알려 줌(전체 확인의 '아직 적용 안 함' 줄과 같게, 2026-12-09)
  const prog = useWedding(id).data?.wedding.progress;
  const refsLeft = prog && prog.zones > 0 ? prog.zones - prog.references_saved : 0;
  // 서버 목록에서 시작해 이 화면에서 고친 값을 들고 있음
  const [local, setLocal] = useState<FixItem[] | null>(null);
  const items = useMemo(() => local ?? fq.data?.items ?? [], [local, fq.data]);
  // 목록이 오기 전에 누른 키는 버림(빈 목록이 서버 목록을 가려 "0 / 0"으로 굳던 문제, 2026-11-23)
  const setItems = useCallback((fn: (xs: FixItem[]) => FixItem[]) => setLocal((prev) => {
    const base = prev ?? fq.data?.items;
    return base ? fn(base) : prev;
  }), [fq.data]);
  const [iRaw, setI] = useState<number | null>(null);
  const firstOpen = items.findIndex((x) => !x.done && !x.excluded);
  const i = iRaw ?? (firstOpen < 0 ? items.length : firstOpen);
  const [learning, setLearning] = useState(false);
  const held = useHoldSpace();
  const { hintSeen, set: setPrefs } = usePrefs();
  const strip = useRef<HTMLDivElement>(null);
  const saving = useRef(false);   // 저장 중에 Enter를 또 누르면 무시(같은 사진 두 번 저장 방지)
  // 키(프로토타입과 같음, 2026-11-23 틴트만 G/M → , . 로): ↑↓ 밝기 · ←→ 색온도 · , . 틴트 초록/마젠타
  // 2026-12-08 사용성 시험: 키보드만으로는 단축키를 모르는 작가가 막힘 → 같은 값을 마우스 슬라이더로도(키보드는 그대로)
  const ROWS: (SliderDef & { key: "dx" | "dm" | "dg" })[] = [
    { key: "dx", label: "밝기", min: -2, max: 2, step: 0.05, fmt: (v) => (Math.abs(v) >= 0.005 ? sign(v, 2) : "0"), unit: "스톱" },
    { key: "dm", label: "색온도", min: -100, max: 100, step: 5, fmt: (v) => (Math.round(v) ? `${v > 0 ? "따뜻하게" : "차갑게"} ${Math.abs(Math.round(v))}` : "0") },
    { key: "dg", label: "틴트", min: -50, max: 50, step: 1, fmt: (v) => (Math.round(v) ? `${v > 0 ? "마젠타" : "초록"} ${Math.abs(Math.round(v))}` : "0") },
  ];
  const setVal = useCallback((k: "dx" | "dm" | "dg", v: number) => {
    setItems((xs) => xs.map((x, j) => (j === i ? { ...x, [k]: Math.round(v * 1000) / 1000 } : x)));
  }, [i, setItems]);


  const it = items[i];
  // ⌘Z / Ctrl+Z: 이 사진의 밝기·색온도·틴트를 한 단계씩 되돌림(2026-12-09 베타 의견)
  const UNDO_KEY = useUndoKeyLabel();
  useUndo(it ? `photo${it.id}` : null, it ? [it.dx, it.dm, it.dg] : null, ([dx, dm, dg]) => {
    if (!it) return;
    setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, dx, dm, dg } : x)));
  });
  const finished = items.length > 0 && i >= items.length;
  const doneN = items.filter((x) => x.done).length;
  const delta: [number, number, number] = it ? [it.dx, it.dm, it.dg] : [0, 0, 0];
  const { url, pending, error: previewError, retry: retryPreview } = usePreview(id, it?.id ?? null, { mode: "zone0", delta, edge: 1600 });

  // 다음 사진 두 장을 미리 그려 둠(서버 현상 캐시를 데움). 사진을 옮길 때만 — 키를 누를 때마다 다시 그리면 지금 사진 그림이 늦어짐(2026-12-09)
  const itemsRef = useRef(items);
  useEffect(() => { itemsRef.current = items; });
  useEffect(() => {
    for (const k of [1, 2]) { const n = itemsRef.current[i + k]; if (n) prefetchImage(renderUrl(id, n.id, { mode: "zone0", edge: 1600, dx: n.dx, dm: n.dm, dg: n.dg })); }
  }, [i, items.length, id]);
  useEffect(() => { strip.current?.querySelector(`[data-i="${i}"]`)?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" }); }, [i]);

  const bump = useCallback((k: "dx" | "dm" | "dg", v: number) => {
    setItems((xs) => xs.map((x, j) => (j === i ? { ...x, [k]: Math.round((x[k] + v) * 1000) / 1000 } : x)));
  }, [i, setItems]);

  const save = useCallback(async () => {
    const cur = items[i];
    if (!cur || saving.current || !url) return;   // 이 사진의 그림이 아직 안 떴으면 저장하지 않음(안 본 사진 저장 방지)
    saving.current = true;
    try {
      await api.saveFix(id, cur.id, { dx: cur.dx, dm: cur.dm, dg: cur.dg });
      const xs = items.map((x, j) => (j === i ? { ...x, done: true } : x));
      setLocal(xs);
      const open = (x: FixItem) => !x.done && !x.excluded;
      const n = xs.findIndex((x, j) => j > i && open(x));
      setI(n >= 0 ? n : (xs.findIndex(open) >= 0 ? xs.findIndex(open) : xs.length));
      if (hintSeen < 3) setPrefs({ hintSeen: hintSeen + 1 });
      void qc.invalidateQueries({ queryKey: ["wedding", id] });   // 위 단계 막대 'N/45'를 바로 갱신(A3)
    } catch (x) { toast.error(x instanceof ApiError ? x.message : "저장하지 못했어요"); }
    finally { saving.current = false; }
  }, [items, i, id, hintSeen, setPrefs, url, qc]);

  // X: 이 사진 제외(다운로드에서 빠짐) → 다음 사진으로. 한 번 더 누르면 다시 넣기
  const toggleExclude = useCallback(async () => {
    const cur = items[i];
    if (!cur || saving.current) return;
    saving.current = true;
    const next = !cur.excluded;
    try {
      await api.decide(id, cur.id, next ? "drop" : null);
      const xs = items.map((x, j) => (j === i ? { ...x, excluded: next } : x));
      setLocal(xs);
      void qc.invalidateQueries({ queryKey: ["wedding", id] });
      if (next) {
        toast(`이 사진을 제외했어요`, { action: { label: "다시 넣기", onClick: () => { void api.decide(id, cur.id, null).then(() => qc.invalidateQueries({ queryKey: ["wedding", id] })); setLocal((p) => (p ?? xs).map((x) => (x.id === cur.id ? { ...x, excluded: false } : x))); } } });
        const open = (x: FixItem) => !x.done && !x.excluded;   // 저장과 같이: 뒤에 없으면 앞쪽 남은 사진으로(안 본 사진을 둔 채 끝나지 않게)
        const n = xs.findIndex((x, j) => j > i && open(x));
        setI(n >= 0 ? n : (xs.findIndex(open) >= 0 ? xs.findIndex(open) : xs.length));
      }
    } catch (x) { toast.error(x instanceof ApiError ? x.message : "제외하지 못했어요"); }
    finally { saving.current = false; }
  }, [items, i, id, qc]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!items.length) return;   // 목록이 오기 전
      const big = e.shiftKey ? 3 : 1;
      const m: Record<string, () => void> = {
        ArrowUp: () => bump("dx", big / 6), ArrowDown: () => bump("dx", -big / 6),
        ArrowRight: () => bump("dm", 10 * big), ArrowLeft: () => bump("dm", -10 * big),
        Comma: () => bump("dg", -5 * big), Period: () => bump("dg", 5 * big),     // 쉼표 = 초록, 마침표 = 마젠타
        KeyG: () => bump("dg", -5 * big), KeyM: () => bump("dg", 5 * big),       // 예전 키도 그대로 동작
        KeyX: () => { if (!e.repeat) toggleExclude(); },   // 누르고 있어도 한 장만
        Digit0: () => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, dx: 0, dm: 0, dg: 0 } : x))),
        Numpad0: () => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, dx: 0, dm: 0, dg: 0 } : x))),
        Enter: () => { if (!e.repeat) save(); },
        Backspace: () => setI(Math.max(0, Math.min(i, items.length) - 1)),
      };
      const f = m[e.code];
      if (f && !finished) { e.preventDefault(); f(); }
      else if (e.code === "Backspace" && finished) { e.preventDefault(); setI(items.length - 1); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [bump, save, i, items.length, finished, setItems, toggleExclude]);

  async function learn() {
    setLearning(true);
    try {
      const { job } = await api.learn(id);
      for (;;) {
        await new Promise((r) => setTimeout(r, 800));
        const j = (await api.job(id, job)).job;
        if (j.state === "done") break;
        if (j.state === "failed" || j.state === "canceled") throw new ApiError(500, j.error || "적용하지 못했어요");
      }
      await qc.invalidateQueries({ queryKey: ["wedding", id] });
      router.push(`/w/${id}/review`);
    } catch (x) { toast.error(x instanceof ApiError ? x.message : "적용하지 못했어요"); setLearning(false); }
  }

  const colors = fq.data?.colors ?? {};
  const excludedN = useMemo(() => items.filter((x) => x.excluded).length, [items]);
  const changed = useMemo(() => items.filter((x) => x.done && !x.excluded && (x.dx || x.dm || x.dg)).length, [items]);

  const allDone = items.length > 0 && items.every((x) => x.done || x.excluded);
  const refUrl = it ? renderUrl(id, it.ref, { mode: "ref", edge: 1600 }) : null;

  // 기준 사진을 하나도 저장하지 않았으면(409) 다시 시도해도 같음 → 할 일만 알려 줌(2026-12-09 점검)
  if (fq.isError && fq.error instanceof ApiError && fq.error.status === 409) return (
    <div role="status" className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
      <p className="text-md text-text">{fq.error.message}</p>
      <p className="text-sm text-text-2">직접 맞추기는 장면마다 기준 사진을 저장한 뒤에 해요.</p>
      <Button className="h-10 px-5" render={<Link href={`/w/${id}/reference`} />} nativeButton={false}>기준 사진 화면으로</Button>
    </div>
  );
  if (fq.isError) return (
    <LoadError message={fq.error instanceof ApiError ? fq.error.message : undefined} onRetry={() => fq.refetch()}>
      <Link className="text-sm text-text-2 underline underline-offset-4" href={`/w/${id}/reference`}>기준 사진 화면으로</Link>
    </LoadError>
  );

  const toolbar = (
    <>
      <span className="font-medium text-text">직접 맞추기</span>
      <span className="text-text-3">기준 사진과 같은 톤·밝기로 보이게 맞춰 주세요. 그대로 좋으면 <Kbd>Enter</Kbd></span>
      <span className="flex-1" />
      {url && pending && <PendingBadge />}
      <span className="tnum text-text-2">{Math.min(i + 1, items.length)} / {items.length}</span>
    </>
  );

  const center = finished ? (
    <div className="grid h-full place-items-center p-8">
      <div className="w-full max-w-md rounded-2xl bg-panel p-8 shadow-card">
        <h1 className="text-[26px] font-semibold tracking-[-0.02em]">직접 맞추기를 마쳤어요</h1>
        <p className="mt-3 text-[15px] text-text-2 tnum">{items.length}장 중 {changed}장을 직접 맞췄고, {items.length - changed - excludedN}장은 그대로 좋다고 했어요{excludedN > 0 ? `. ${excludedN}장은 제외했어요` : ""}.</p>
        <p className="mt-1 text-[13px] text-text-3">이제 이 값을 배워서 나머지 사진에 적용해요.</p>
        <Button className="mt-7 h-11 px-6 text-[15px]" onClick={learn} disabled={!allDone || learning}>
          {learning ? <><Loader2 className="animate-spin" /> 나머지 사진에 적용하는 중…</> : "나머지 사진에 적용"}
        </Button>
        <p className="mt-4 text-sm text-text-3"><Kbd>Backspace</Kbd> 로 돌아가 고칠 수 있어요</p>
      </div>
    </div>
  ) : (
    <div className="grid h-full grid-cols-2">
      <div className="relative min-w-0 border-r border-line/60">
        <PhotoStage src={refUrl} label="기준 사진" />
        {it && (
          <span className="pointer-events-none absolute left-4 top-4 inline-flex items-center gap-1.5 rounded bg-black/70 px-2 py-1 text-xs font-semibold text-white">
            <span aria-hidden className="size-2 rounded-full" style={{ background: colors[it.zone] ?? zoneColor(it.zone) }} />기준 사진 · 장면 {it.zone + 1}
          </span>
        )}
      </div>
      <div className="relative min-w-0">
        <PhotoStage src={url} beforeSrc={it ? renderUrl(id, it.id, { mode: "before" }) : null} showBefore={held} label="지금 사진" />
        {!held && it && <span className="pointer-events-none absolute left-4 top-4 rounded bg-black/70 px-2 py-1 text-xs font-semibold text-white">지금 사진{it.excluded ? " · 제외됨" : ""}</span>}
        {/* 그림이 뜨기 전의 Enter는 저장하지 않음(안 본 사진 저장 방지) → 왜 안 넘어가는지 한 줄로 알려 줌 */}
        {it && !url && !previewError && <p role="status" className="pointer-events-none absolute left-0 right-0 top-1/2 text-center text-sm text-on-canvas-2">사진을 불러오는 중… 뜨면 Enter로 저장해요</p>}
        {it && !url && previewError && (
          <p role="alert" className="absolute left-0 right-0 top-1/2 text-center text-sm text-on-canvas-2">
            사진을 만들지 못했어요. <button className="underline underline-offset-2 hover:text-on-canvas" onClick={retryPreview}>다시 시도</button>
          </p>
        )}
      </div>
      {hintSeen < 3 && (
        <p className="pointer-events-none absolute bottom-2 left-0 right-0 text-center text-xs text-text-3">
          <Kbd>↑</Kbd><Kbd>↓</Kbd> 밝기 · <Kbd>←</Kbd><Kbd>→</Kbd> 색온도 · <Kbd>,</Kbd><Kbd>.</Kbd> 틴트 · <Kbd>Enter</Kbd> 저장하고 다음 · <Kbd>X</Kbd> 제외
        </p>
      )}
    </div>
  );

  const right = (
    <div className="flex h-full flex-col">
      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        <div className="flex items-baseline justify-between">
          <PanelLabel icon={finished ? SlidersHorizontal : ImageIcon}>{finished ? "직접 맞추기" : "이 사진"}</PanelLabel>
          <span className="text-[13px] tnum text-text-2">{finished ? `${doneN} / ${items.length}장 맞춤` : `${i + 1} / ${items.length}`}</span>
        </div>
        {it && !finished && (
          <>
            <div>
              {ROWS.map((r) => (
                <SliderRow key={r.key} def={r} value={it[r.key]} reset={0}
                  onChange={(v) => setVal(r.key, v)}
                  // 손을 떼면 슬라이더에서 포커스를 빼서, 다음 ↑↓←→가 '밝기·색온도' 키로 돌아가게
                  onCommit={() => (document.activeElement as HTMLElement | null)?.blur?.()} />
              ))}
            </div>
            {/* 색온도 값은 미레드(엔진 tonefix.py). 단위를 몰라 헷갈렸음(2026-12-08 사용성 시험) → 라이트룸 색온도로 대략 얼마인지 */}
            <p className="text-[11.5px] leading-relaxed text-text-3">색온도 40 ≈ 라이트룸 색온도 약 1,000K(5,500K 기준)</p>
            <p className="text-[11.5px] leading-relaxed text-text-3">
              키보드: <Kbd>↑</Kbd><Kbd>↓</Kbd> 밝기 · <Kbd>←</Kbd><Kbd>→</Kbd> 색온도 · <Kbd>,</Kbd><Kbd>.</Kbd> 틴트 · <Kbd>{UNDO_KEY}</Kbd> 되돌리기 · <Kbd>Shift</Kbd> 3배 · <Kbd>0</Kbd> 처음 값으로
            </p>
            <button onClick={toggleExclude} className="flex w-full items-center justify-between rounded-lg border border-line px-3 py-2 text-left text-[13px] text-text-2 hover:bg-hover hover:text-text">
              <span>{it.excluded ? "이 사진을 제외했어요 · 다시 넣기" : "흔들렸거나 못 쓰는 사진이면 제외"}</span><Kbd>X</Kbd>
            </button>
          </>
        )}
      </div>
      <div className="space-y-2 border-t border-line p-4">
        <div className="flex gap-2">
          <Button variant="outline" className="h-10 flex-1" disabled={i === 0} onClick={() => setI(Math.max(0, i - 1))}><ChevronLeft /> 이전</Button>
          <Button className="h-10 flex-[2]" disabled={finished} onClick={save}>저장하고 다음 <ChevronRight /></Button>
        </div>
      </div>
    </div>
  );

  const stripEl = (
    <div ref={strip} className="flex h-[86px] items-center gap-1.5 overflow-x-auto px-3" aria-label="직접 맞출 사진">
      {items.map((x, j) => (
        <button key={x.id} data-i={j} onClick={() => setI(j)} aria-label={`${j + 1}번째 사진${x.done ? " (맞춤)" : ""}${x.excluded ? " (제외됨)" : ""}`}
          className={cn("relative h-[66px] w-[99px] shrink-0 overflow-hidden rounded-[4px] bg-canvas outline-offset-1",
            j === i ? "outline-2 outline-text" : "opacity-80 hover:opacity-100", x.excluded && "opacity-40")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img loading="lazy" src={renderUrl(id, x.id, { mode: "zone0", edge: 240, dx: x.dx, dm: x.dm, dg: x.dg })} alt="" className="h-full w-full object-cover" />
          <span aria-hidden className="absolute bottom-0 left-0 h-1 w-full" style={{ background: colors[x.zone] ?? zoneColor(x.zone) }} />
          {x.excluded ? <span className="absolute left-1 top-1"><PhotoBadge kind="excluded" /></span>
            : x.done && <span className="absolute left-1 top-1"><PhotoBadge kind="fixed" /></span>}
        </button>
      ))}
    </div>
  );

  const status = (
    <>
      <span>{doneN} / {items.length}장 맞춤</span>
      {changed > 0 && <span>값을 바꾼 사진 {changed}장</span>}
      {it && <span>장면 {it.zone + 1}</span>}
    </>
  );

  return (
    <DesktopOnly>
      <WorkNext>
        <Button className="h-8 rounded-lg px-3.5 text-[13px]" disabled={!allDone || learning} onClick={learn}
          title={allDone ? undefined : "모든 사진을 저장하거나 제외하면 넘어갈 수 있어요"}>
          {learning ? <><Loader2 className="animate-spin" /> 적용하는 중…</> : "나머지 사진에 적용 →"}
        </Button>
      </WorkNext>
      <WorkLayout toolbar={toolbar} right={right} strip={stripEl} status={status} center={refsLeft > 0 ? (
        <div className="flex h-full flex-col">
          <div className="shrink-0 border-b border-line bg-raised px-4 py-2 text-[13px] text-warn-fg">
            기준 사진을 저장하지 않은 장면이 {refsLeft}개 있어요. 그 장면 사진은 아직 기준이 없어요. <Link className="font-medium underline" href={`/w/${id}/reference`}>기준 사진 화면</Link>에서 먼저 저장해 주세요.
          </div>
          <div className="relative min-h-0 flex-1">{center}</div>
        </div>
      ) : center} />
    </DesktopOnly>
  );
}
