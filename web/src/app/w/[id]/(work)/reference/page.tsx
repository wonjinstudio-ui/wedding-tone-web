"use client";
// ⑤ 기준 사진(2026-12-08 개편, 설계 3-3): 왼쪽 미리보기·장면 목록 · 가운데 한 장/전후 비교 · 오른쪽 히스토그램·슬라이더(빛·색·마무리) · 아래 같은 장면 미리보기
// 키보드: ↑↓ 조정할 항목 고르기(테두리) · ←→ 값 바꾸기(Shift ×5) · W 흰색 찍기 · Space 원본 · Z 확대. DESIGN.md 12절
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useHotkeys } from "react-hotkeys-hook";
import { Check, Image as ImageIcon } from "lucide-react";
import { toast } from "sonner";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DesktopOnly, WorkLayout, WorkNext } from "@/components/app/work-shell";
import { PendingBadge, PhotoStage, isTyping, useHoldSpace } from "@/components/app/photo-stage";
import { REF_GROUPS, REF_SLIDERS, SliderRow } from "@/components/app/slider-row";
import { Kbd, LoadError, PanelLabel, PhotoBadge, Segmented } from "@/components/app/bits";
import { PhotoInfo } from "@/components/app/histogram";
import { api, ApiError, renderUrl, type Settings, type Zone } from "@/lib/api";
import { usePreview } from "@/lib/preview";
import { useAccountPrefs, zoneColor } from "@/lib/hooks";
import { useConfirm, useLeaveGuard } from "@/components/app/confirm";

// 장면(코드 이름 zone)마다 다른 빛 값(노출·색온도·틴트)은 빼고, 작가 스타일 값만 다른 장면에서 가져옴 (2026-11-23 페르소나 피드백)
// 2026-11-24(페르소나 4차): 하이라이트·섀도는 장면마다 다른 값이라 빼고 진짜 스타일 값만(역광 구역의 섀도 +15가 밤 장면에 따라가던 문제)
const STYLE_KEYS = ["contrast", "saturation", "sharpen", "vignette"] as const;
const STYLE_TEXT = "대비·채도·샤프닝·비네팅";

/** 장면의 빛을 한마디로(찍힌 색온도 기준) */
// 장면 설명: 빛의 색(색온도) + 이 결혼식 안에서 밝은지 어두운지 + 촬영 시각.
// 2026-12-08 사용성 시험: 색온도만 보고 '낮 빛'이라 했는데 실제는 어두운 예식장(LED 조명), 같은 이름이 두 번씩 나왔음 → 빛의 '출처'는 말하지 않고 색만.
const lightText = (k: number) => (k < 3600 ? "노란 조명" : k < 4600 ? "따뜻한 빛" : k < 5800 ? "흰 빛" : "푸른 빛");
function sceneText(z: Zone, all: Zone[]) {
  const evs = all.map((x) => x.ev).filter((v): v is number => v != null).sort((a, b) => a - b);
  const med = evs.length ? evs[Math.floor(evs.length / 2)] : null;
  const bright = z.ev == null || med == null ? "" : z.ev <= med - 1 ? " · 어두운 곳" : z.ev >= med + 1 ? " · 밝은 곳" : "";
  return `${lightText(z.cct)}${bright}`;
}
const timeText = (z: Zone) => (z.t0 ? (z.t1 && z.t1 !== z.t0 ? `${z.t0}~${z.t1}` : z.t0) : "");

const base = (z: Zone): Settings => ({ exposure: 0, temp: Math.round(z.ref_cct || z.cct || 5000), tint: 0, contrast: 0, highlights: 0, shadows: 0, saturation: 0, sharpen: 0, vignette: 0 });

export default function ReferencePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const zq = useQuery({ queryKey: ["zones", id], queryFn: () => api.zones(id) });
  const zones = useMemo(() => zq.data ?? [], [zq.data]);
  const [curRaw, setCur] = useState(0);
  const [edits, setEdits] = useState<Record<number, Settings>>({});
  const [pick, setPick] = useState(false);
  const [view, setView] = useState<"one" | "compare">("one");
  const [saving, setSaving] = useState(false);
  const [picking, setPicking] = useState(false);     // 화이트 밸런스 스포이트 모드(W)
  const held = useHoldSpace();
  useHotkeys("w", () => setPicking((v) => !v));
  useHotkeys("escape", () => setPicking(false));

  const cur = curRaw < zones.length ? curRaw : 0;
  const z = zones[cur];
  const S: Settings | null = z ? edits[z.zone] ?? { ...base(z), ...(z.settings ?? {}) } : null;
  const dirty = z && S && JSON.stringify(S) !== JSON.stringify({ ...base(z), ...(z.settings ?? {}) });
  // 장면을 옮겨 다녀도 바꾼 값은 남아 있음 → 어느 장면이든 저장 안 한 값이 있으면 화면을 떠나기 전에 물음
  const unsaved = zones.filter((x) => edits[x.zone] && JSON.stringify(edits[x.zone]) !== JSON.stringify({ ...base(x), ...(x.settings ?? {}) }));
  const [leaveAsk, leaveEl] = useConfirm();
  useLeaveGuard(unsaved.length > 0, leaveAsk, {
    title: "저장하지 않은 보정값이 있어요",
    body: `${unsaved.map((x) => `장면 ${x.zone + 1}`).join(", ")}의 바꾼 값을 아직 저장하지 않았어요. 이대로 나가면 사라져요.`,
    ok: "저장 안 하고 나가기", cancel: "머무르기", danger: true,
  });
  // 색온도가 비어 있으면(찍은 그대로) 그 구역의 찍힌 색온도로 보여 줌
  const val = (k: keyof Settings) => (S?.[k] as number | null | undefined) ?? (z ? (base(z)[k] as number) : 0) ?? 0;
  const set = (k: keyof Settings, v: number) => z && S && setEdits((e) => ({ ...e, [z.zone]: { ...S, [k]: v } }));
  const { url, pending } = usePreview(id, z?.ref ?? null, { settings: S ?? undefined, edge: 1600 });

  // 같은 장면 사진(아래 줄): 슬라이더를 놓았을 때만 다시 그림. 기준 사진 파일 이름(촬영 정보용)도 여기서
  const strip = useQuery({
    queryKey: ["strip", id, z?.zone, z?.ref], enabled: !!z,
    queryFn: async () => {
      const r = await api.photos(id, { zone: z!.zone, limit: 1000 });
      const others = r.items.filter((p) => p.id !== z!.ref);
      const n = Math.min(10, others.length);
      return { refName: r.items.find((p) => p.id === z!.ref)?.name ?? null,
        ids: Array.from({ length: n }, (_, i) => others[Math.floor((i * others.length) / n)].id) };
    },
  });
  // 슬라이더를 놓았을 때의 값으로만 아래 줄을 다시 그림(움직이는 동안은 그대로)
  const [snap, setSnap] = useState<{ zone: number; s: Settings } | null>(null);
  const stripS: Settings | null = z ? (snap && snap.zone === z.zone ? snap.s : { ...base(z), ...(z.settings ?? {}) }) : null;

  // 키보드: ↑↓로 항목 고르기, ←→로 값 바꾸기. 슬라이더에 포커스가 있어도 두 번 움직이지 않게 capture 단계에서 먼저 받음
  // 고른 슬라이더는 구역마다 기억(새 구역은 노출부터)
  const [actMap, setActMap] = useState<Record<number, number>>({});
  const act = z ? actMap[z.zone] ?? 0 : 0;
  const setAct = (f: (a: number) => number) => z && setActMap((m) => ({ ...m, [z.zone]: f(m[z.zone] ?? 0) }));
  // 스타일 값 가져올 구역: 목록에서 이 구역 앞쪽으로 가장 가까운 저장된 구역, 없으면 뒤쪽
  const src = z ? [...zones.slice(0, cur).reverse(), ...zones.slice(cur + 1)].find((x) => x.settings) : undefined;
  const srcDiffers = !!(src && S && STYLE_KEYS.some((k) => ((src.settings?.[k] as number) ?? 0) !== ((S[k] as number) ?? 0)));
  // 작가별 스타일 이어 쓰기(C2): 이 결혼식에 저장한 구역이 아직 없으면 지난 결혼식 기준 컷의 스타일 값을 가져올 수 있게(자동으로 넣지는 않음)
  const { refStyle } = useAccountPrefs();
  const past = !src && refStyle && refStyle.wedding !== id ? refStyle : null;
  const pastDiffers = !!(past && S && STYLE_KEYS.some((k) => (past.values[k] ?? 0) !== ((S[k] as number) ?? 0)));
  function applyStyle(values: Partial<Record<(typeof STYLE_KEYS)[number], number>>) {
    if (!z || !S) return;
    const next = { ...S };
    for (const k of STYLE_KEYS) next[k] = values[k] ?? 0;
    setEdits((e) => ({ ...e, [z.zone]: next }));
    setSnap({ zone: z.zone, s: next });
  }
  const copyStyle = () => src?.settings && applyStyle(Object.fromEntries(STYLE_KEYS.map((k) => [k, src.settings![k] as number])));
  const snapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey || !z || !S || pick) return;
      if (e.code === "ArrowUp" || e.code === "ArrowDown") {
        e.preventDefault(); e.stopPropagation();
        // 맨 위·맨 아래에서 멈춤(예전엔 한 바퀴 돌아 '↑ 여러 번 = 노출'이 안 통했음, 페르소나 4차)
        setAct((a) => Math.max(0, Math.min(REF_SLIDERS.length - 1, a + (e.code === "ArrowDown" ? 1 : -1))));
      } else if (e.code === "ArrowLeft" || e.code === "ArrowRight") {
        e.preventDefault(); e.stopPropagation();
        const d = REF_SLIDERS[act], k = d.key as keyof Settings;
        const step = d.step * (e.shiftKey ? 5 : 1) * (e.code === "ArrowRight" ? 1 : -1);
        const v = Math.min(d.max, Math.max(d.min, Math.round((val(k) + step) / d.step) * d.step));
        const next = { ...S, [k]: v };
        setEdits((x) => ({ ...x, [z.zone]: next }));
        if (snapTimer.current) clearTimeout(snapTimer.current);
        snapTimer.current = setTimeout(() => setSnap({ zone: z.zone, s: next }), 450);   // 손을 떼면 아래 줄 다시 그림
      }
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- val은 z·S로만 정해짐
  }, [z, S, act, pick]);
  useEffect(() => () => { if (snapTimer.current) clearTimeout(snapTimer.current); }, []);

  // 흰색 찍기: 누른 자리가 흰색이 되는 색온도·틴트를 엔진에서 받아 슬라이더에 넣음(저장은 '저장하고 다음 장면'에서)
  async function pickWhite(x: number, y: number, pure = false) {
    if (!z || !S) return;
    setPicking(false);
    try {
      const r = await api.pickWhite(id, z.ref, x, y, pure);
      const sign = (n: number) => (n > 0 ? "+" : "") + n;
      // 이미 날아간 곳은 색 정보가 없어 값을 바꾸지 않음(6차: 경고를 띄우면서 값은 3723K → 3700K로 바뀌어 헷갈렸음)
      if (r.clipped) { toast.warning("찍은 곳이 이미 하얗게 날아간 부분이라 색을 알 수 없어요. 값은 그대로 두었어요 — 결이 보이는 흰 부분을 찍어 주세요"); return; }
      const next = { ...S, temp: r.temp, tint: r.tint };
      setEdits((e) => ({ ...e, [z.zone]: next }));
      setSnap({ zone: z.zone, s: next });
      const what = pure ? "순백으로" : "드레스(아이보리) 기준으로";
      if (r.shaded) toast.warning(`이 사진의 다른 흰 부분보다 어두운 곳이에요(그늘·다른 빛일 수 있어요). 차갑게 잡혔으면 빛을 정면으로 받은 흰 부분을 다시 찍어 주세요 · 색온도 ${r.temp}K · 틴트 ${sign(r.tint)}`);
      else if (r.limited) toast.warning(`슬라이더 끝까지 맞췄어요(정확히는 ${r.exact.temp}K · 틴트 ${r.exact.tint}). 찍은 곳이 흰색이 맞는지 확인해 주세요`);
      else toast(`찍은 곳을 ${what} 맞췄어요 · 색온도 ${r.temp}K · 틴트 ${sign(r.tint)}${pure ? "" : " · 흰 벽·종이처럼 순백이면 Shift를 누르고 누르기"}`);
    } catch (x) { toast.error(x instanceof ApiError ? x.message : "흰색을 맞추지 못했어요"); }
  }

  async function save() {
    if (!z || !S) return;
    setSaving(true);
    try {
      await api.saveReference(id, z.zone, S);
      await qc.invalidateQueries({ queryKey: ["zones", id] });
      setEdits((e) => { const n = { ...e }; delete n[z.zone]; return n; });
      // 다음 장면은 0에서 시작(2026-11-25 직접 시험: 앞 장면 값이 따라와 헷갈림 — 예전엔 스타일 값을 자동으로 넣었음).
      // 같은 스타일을 쓰고 싶으면 '장면 N 보정값 불러오기' 버튼으로 직접 가져옴
      const nextIdx = zones.findIndex((x, i) => i !== cur && !x.settings);
      if (nextIdx >= 0) setCur(nextIdx);
      // 마지막 장면까지 저장하면 다음 할 일을 알려 줌(오른쪽 위 버튼만 조용히 켜져 놓치기 쉬웠음, 2026-12-08 사용성 시험)
      else if (!z.settings) toast(`${zones.length}개 장면을 모두 저장했어요`, {
        description: "이제 직접 맞추기에서 골라 둔 사진들을 기준 사진에 맞춰요.",
        action: { label: "직접 맞추기로", onClick: () => router.push(`/w/${id}/fixes`) },
      });
    } catch (x) { toast.error(x instanceof ApiError ? x.message : "저장하지 못했어요"); }
    setSaving(false);
  }

  async function changeRef(pid: number) {
    if (!z || !S) return;
    try {
      await api.saveReference(id, z.zone, S, pid);
      await qc.invalidateQueries({ queryKey: ["zones", id] });
      setPick(false);
    } catch (x) { toast.error(x instanceof ApiError ? x.message : "바꾸지 못했어요"); }
  }

  const allSaved = zones.length > 0 && zones.every((x) => x.settings);

  if (zq.isError) return <LoadError message={zq.error instanceof ApiError ? zq.error.message : undefined} onRetry={() => zq.refetch()} />;
  const savedCount = zones.filter((x) => x.settings).length;
  const beforeUrl = z ? renderUrl(id, z.ref, { mode: "before" }) : null;
  const onPick = picking ? pickWhite : undefined;
  const sliderIndex = (key: string) => REF_SLIDERS.findIndex((d) => d.key === key);

  const left = (
    <div className="space-y-5 p-4">
      <section>
        <PanelLabel>미리보기</PanelLabel>
        <div className="mt-2 aspect-[3/2] overflow-hidden rounded-md bg-canvas">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {url && <img src={url} alt="" className="size-full object-contain" />}
        </div>
      </section>
      <section>
        <div className="flex items-baseline justify-between">
          <PanelLabel>장면</PanelLabel>
          <span className="text-[11px] text-text-3 tnum">{savedCount} / {zones.length} 저장됨</span>
        </div>
        <ul className="-mx-2 mt-1.5">
          {zones.map((x, i) => (
            <li key={x.zone}>
              <button onClick={() => setCur(i)} aria-current={i === cur}
                className={cn("flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left hover:bg-hover", i === cur && "bg-raised")}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={renderUrl(id, x.ref, { mode: "ref", edge: 160, v: JSON.stringify(x.settings) })} alt="" className="h-9 w-[54px] shrink-0 rounded-[3px] bg-canvas object-cover" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-[13px] font-medium">
                    <span aria-hidden className="size-2 rounded-full" style={{ background: zoneColor(x.zone) }} />장면 {x.zone + 1}
                    {timeText(x) && <span className="text-[11.5px] font-normal text-text-3 tnum">{timeText(x)}</span>}
                  </span>
                  <span className="block truncate text-[11.5px] text-text-3 tnum">{sceneText(x, zones)} · {x.n.toLocaleString("ko-KR")}장</span>
                </span>
                {x.settings ? <Check aria-label="저장됨" className="size-3.5 shrink-0 text-success-fg" /> : null}
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section className="rounded-lg bg-raised p-3">
        <h3 className="text-[12.5px] font-semibold">기준 사진이란?</h3>
        <p className="mt-1 text-[12px] leading-relaxed text-text-2">
          같은 빛 아래에서 찍힌 사진 묶음을 <b className="font-semibold text-text">장면</b>이라고 해요. 장면마다 기준 사진 한 장을 보정하면, 그 값이 같은 장면 사진의 출발점이 돼요.
        </p>
      </section>
      <button onClick={() => setPick(true)} disabled={!z}
        className="flex w-full items-center gap-2 rounded-lg border border-line px-3 py-2 text-left text-[13px] text-text-2 hover:bg-hover hover:text-text disabled:opacity-50">
        <ImageIcon className="size-4 shrink-0" />다른 사진을 기준으로 바꾸기
      </button>
    </div>
  );

  const toolbar = (
    <>
      <span className="flex items-center gap-2 font-medium text-text">
        {z && <span aria-hidden className="size-2 rounded-full" style={{ background: zoneColor(z.zone) }} />}
        {z ? `장면 ${z.zone + 1} · 기준 사진` : "기준 사진"}
      </span>
      {url && pending && <PendingBadge />}
      <span className="flex-1" />
      <Segmented ariaLabel="보기" value={view} onChange={setView} options={[{ value: "one", label: "한 장" }, { value: "compare", label: "전후 비교" }]} />
      <span className="flex-1" />
      <span className="flex items-center gap-1.5 text-text-3"><Kbd>Space</Kbd> 누르고 있으면 원본 · <Kbd>Z</Kbd> 확대 · <Kbd>W</Kbd> 흰색 찍기</span>
    </>
  );

  const center = (
    <>
      {view === "one" ? (
        <PhotoStage src={url} beforeSrc={beforeUrl} showBefore={held} onPick={onPick} label="기준 사진" />
      ) : (
        <div className="grid h-full grid-cols-2">
          <div className="relative min-w-0 border-r border-line/60">
            <PhotoStage src={beforeUrl} label="원본" />
            <span className="pointer-events-none absolute left-4 top-4 rounded bg-black/70 px-2 py-1 text-xs font-semibold text-white">원본</span>
          </div>
          <div className="relative min-w-0">
            <PhotoStage src={url} beforeSrc={beforeUrl} showBefore={held} onPick={onPick} label="보정" />
            {!held && <span className="pointer-events-none absolute left-4 top-4 rounded bg-black/70 px-2 py-1 text-xs font-semibold text-white">보정</span>}
          </div>
        </div>
      )}
      {picking && (
        <p role="status" className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-md bg-black/75 px-3 py-1.5 text-sm text-white">
          흰색 찍기: 흰 드레스·흰 벽처럼 원래 흰 곳을 누르세요 · <Kbd>Shift</Kbd>+누르기 순백 · <Kbd>Esc</Kbd> 취소
        </p>
      )}
    </>
  );

  const right = (
    <div className="flex h-full flex-col">
      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        <PhotoInfo id={id} name={strip.data?.refName ?? null} src={url} />
        <div className="flex items-center justify-between">
          <p className="text-[12px] text-text-3">이 값이 같은 장면 사진의 출발점이 돼요.</p>
          {dirty && <span className="shrink-0 text-xs text-warn-fg">저장 안 함</span>}
        </div>
        {z && S && REF_GROUPS.map((g) => (
          <section key={g.label}>
            <PanelLabel className="mb-1">{g.label}</PanelLabel>
            <div>
              {g.items.map((d) => {
                const i = sliderIndex(d.key);
                return (
                  <SliderRow key={d.key} active={i === act} onSelect={() => setAct(() => i)} def={d.key === "temp" ? { ...d, center: base(z).temp ?? 5000 } : d}
                    value={val(d.key as keyof Settings)} reset={(base(z)[d.key as keyof Settings] as number) ?? 0}
                    onChange={(v) => set(d.key as keyof Settings, v)} onCommit={() => z && S && setSnap({ zone: z.zone, s: { ...S } })} />
                );
              })}
            </div>
          </section>
        ))}
        <p className="text-[11.5px] text-text-3"><Kbd>↑</Kbd><Kbd>↓</Kbd> 항목 고르기 · <Kbd>←</Kbd><Kbd>→</Kbd> 값 · <Kbd>Shift</Kbd> 크게</p>
        <div className="space-y-2">
          <button onClick={() => setPicking((v) => !v)} aria-pressed={picking}
            className={cn("block w-full rounded-lg border px-3 py-2 text-left text-[13px] hover:bg-hover", picking ? "border-text text-text" : "border-line text-text-2")}>
            <span className="flex items-center justify-between">흰색 찍기 <Kbd>W</Kbd></span>
            <span className="mt-0.5 block text-[11.5px] leading-snug text-text-3">사진에서 원래 흰 곳(드레스·벽)을 누르면 그곳이 흰색이 되게 색온도·틴트를 맞춰요. 드레스는 아이보리로 보고 아주 살짝 따뜻하게, Shift를 누르고 누르면 순백</span>
          </button>
          {src && srcDiffers && (
            <button onClick={copyStyle} className="block w-full rounded-lg border border-line px-3 py-2 text-left text-[13px] text-text-2 hover:bg-hover hover:text-text">
              장면 {src.zone + 1} 보정값 불러오기
              <span className="mt-0.5 block text-[11.5px] text-text-3">{STYLE_TEXT}만 (노출·색온도·하이라이트·섀도는 이 장면 그대로)</span>
            </button>
          )}
          {past && pastDiffers && (
            <button onClick={() => applyStyle(past.values)} className="block w-full rounded-lg border border-line px-3 py-2 text-left text-[13px] text-text-2 hover:bg-hover hover:text-text">
              지난 보정값 불러오기
              <span className="mt-0.5 block text-[11.5px] text-text-3">‘{past.title}’의 {STYLE_TEXT} (노출·색온도·하이라이트·섀도는 이 장면 그대로)</span>
            </button>
          )}
        </div>
      </div>
      <div className="space-y-2 border-t border-line p-4">
        <Button className="h-10 w-full text-[14px]" variant={z?.settings && !dirty ? "secondary" : "default"} onClick={save} disabled={saving || !z || (!!z.settings && !dirty)}>
          {z?.settings && !dirty ? "✓ 저장됨" : zones.some((x, i) => i !== cur && !x.settings) ? "저장하고 다음 장면 →" : "저장하기"}
        </Button>
        <Button variant="ghost" className="h-8 w-full text-text-2" disabled={!dirty}
          onClick={() => z && setEdits((e) => { const n = { ...e }; delete n[z.zone]; return n; })}>되돌리기</Button>
      </div>
    </div>
  );

  const stripEl = (
    <div>
      <div aria-hidden className="h-1" style={{ background: z ? zoneColor(z.zone) : undefined }} />
      <div className="flex h-[82px] items-center gap-1.5 overflow-x-auto px-3" aria-label="같은 장면 미리보기">
        <span className="w-[72px] shrink-0 text-[11.5px] leading-tight text-text-3">같은 장면에<br />적용하면</span>
        {z && stripS && strip.data?.ids.map((pid) => <StripThumb key={pid} id={id} pid={pid} settings={stripS} />)}
      </div>
    </div>
  );

  const status = (
    <>
      {z && <span>장면 {z.zone + 1} / {zones.length}</span>}
      {strip.data?.refName && <span>기준 사진 {strip.data.refName}</span>}
      <span>{savedCount} / {zones.length} 장면 저장됨</span>
    </>
  );

  return (
    <DesktopOnly>
      <WorkNext>
        <Button className="h-8 rounded-lg px-3.5 text-[13px]" disabled={!allSaved} onClick={async () => {
            if (unsaved.length && !(await leaveAsk({ title: "저장하지 않은 보정값이 있어요", body: `${unsaved.map((x) => `장면 ${x.zone + 1}`).join(", ")}의 바꾼 값을 아직 저장하지 않았어요.`, ok: "저장 안 하고 넘어가기", cancel: "머무르기", danger: true }))) return;
            router.push(`/w/${id}/fixes`);
          }}
          title={allSaved ? undefined : "장면마다 기준 사진을 저장하면 넘어갈 수 있어요"}>다음: 직접 맞추기 →</Button>
      </WorkNext>
      <WorkLayout left={left} toolbar={toolbar} center={center} right={right} strip={stripEl} status={status} />

      <Dialog open={pick} onOpenChange={setPick}>
        <DialogContent className="rounded-xl bg-panel text-text sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>장면 {z ? z.zone + 1 : ""}의 다른 사진을 기준으로</DialogTitle>
            <DialogDescription className="text-text-2">빛이 가장 대표적인 사진을 고르세요. 보정값은 그대로 가져가요.</DialogDescription>
          </DialogHeader>
          {z && <Candidates id={id} zone={z.zone} current={z.ref} onPick={changeRef} />}
        </DialogContent>
      </Dialog>
      {leaveEl}
    </DesktopOnly>
  );
}

function StripThumb({ id, pid, settings }: { id: string; pid: number; settings: Settings }) {
  const { url } = usePreview(id, pid, { settings, edge: 320 });
  return (
    <div className="h-[66px] w-[99px] shrink-0 overflow-hidden rounded-[4px] bg-canvas">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url && <img src={url} alt="" className="h-full w-full object-cover" />}
    </div>
  );
}

function Candidates({ id, zone, current, onPick }: { id: string; zone: number; current: number; onPick: (pid: number) => void }) {
  const q = useQuery({ queryKey: ["cand", id, zone], queryFn: () => api.candidates(id, zone, 12) });
  return (
    <div className="mt-2 grid grid-cols-4 gap-3">
      {q.data?.candidates.map((pid) => (
        <button key={pid} onClick={() => pid !== current && onPick(pid)} disabled={pid === current}
          className={cn("relative aspect-[3/2] overflow-hidden rounded-[2px] bg-canvas outline-offset-2 hover:outline hover:outline-2 hover:outline-text-2",
            pid === current && "outline outline-2 outline-text")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={renderUrl(id, pid, { mode: "before", edge: 360 })} alt="" className="h-full w-full object-cover" />
          {pid === current && <span className="absolute left-1.5 top-1.5"><PhotoBadge kind="ref" /></span>}
        </button>
      ))}
    </div>
  );
}
