"use client";
// 가입 전 체험(2026-12-08, 28번 배울 점 1): 로그인 없이 JPG 10장까지 → 조명 구역 나누기 → 구역마다 엔진이 고른 기준 컷에
// 나머지를 맞춘 결과를 '카메라 원본 / 톤 맞춤' 비교로. 다운로드 없음, 1시간 뒤 자동 삭제. useMe를 쓰지 않음(로그인 화면으로 보내지 않게).
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useDropzone } from "react-dropzone";
import { ReactCompareSlider, ReactCompareSliderImage } from "react-compare-slider";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Bar, Logo } from "@/components/app/bits";
import { api, ApiError, COPY, fmt, trialRenderUrl, type TrialStatus } from "@/lib/api";
import { pickJpegs, uploadAll, type UploadState } from "@/lib/upload";

type Phase = "loading" | "pick" | "uploading" | "analyzing" | "ready" | "failed";

export default function TryPage() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [st, setSt] = useState<UploadState | null>(null);
  const [status, setStatus] = useState<TrialStatus | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const max = status?.trial.max_photos ?? 10;

  // 같은 브라우저에서 1시간 안에 다시 오면 이어서 보여 줌
  useEffect(() => {
    api.trial().then((s) => { setStatus(s); setPhase(s.stage === "uploading" ? "pick" : s.stage); })
      .catch(() => setPhase("pick"));
  }, []);

  // 분석 중이면 2초마다 확인
  useEffect(() => {
    if (phase !== "analyzing") return;
    const t = setInterval(async () => {
      try {
        const s = await api.trial();
        setStatus(s);
        if (s.stage === "ready" || s.stage === "failed") setPhase(s.stage);
      } catch (x) { setErr(x instanceof ApiError ? x.message : "잠시 뒤에 다시 시도해 주세요"); setPhase("failed"); }
    }, 2000);
    return () => clearInterval(t);
  }, [phase]);

  async function start(files: File[]) {
    const jpgs = pickJpegs(files);
    setErr(null);
    if (!jpgs.length) { setErr("JPG 사진이 없어요. 카메라 JPG 파일(.jpg)을 골라 주세요."); return; }
    if (jpgs.length > max) { setErr(`체험은 ${max}장까지예요. 지금 ${fmt.n(jpgs.length)}장이에요.`); return; }
    const ac = new AbortController();
    abort.current = ac;
    setPhase("uploading");
    try {
      await api.trialStart();
      const res = await uploadAll("trial", jpgs, setSt, ac.signal, api.trialUploadPlan);
      if (res.done === 0) throw new ApiError(400, res.failed[0]?.reason || "사진을 올리지 못했어요");
      await api.trialAnalyze();
      setPhase("analyzing");
    } catch (x) { setErr(x instanceof ApiError ? x.message : "시작하지 못했어요. 잠시 뒤 다시 시도해 주세요"); setPhase("pick"); setSt(null); }
  }

  async function removeNow() {
    try { await api.trialDelete(); } catch { /* 이미 지워졌으면 그대로 */ }
    setStatus(null); setSt(null); setErr(null); setPhase("pick");
  }

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    onDrop: (files) => start(files), noClick: true, noKeyboard: true, disabled: phase !== "pick",
    accept: { "image/jpeg": [".jpg", ".jpeg"] }, useFsAccessApi: false,
  });

  const deleteAt = status ? new Date(status.trial.delete_at).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" }) : null;
  const photos = status?.photos ?? [];
  // 기준 컷이 아닌 사진(맞춘 결과가 보이는 것)을 먼저
  const shown = [...photos].sort((a, b) => Number(a.is_ref) - Number(b.is_ref) || a.zone - b.zone);
  // 사진마다 빛이 달라 구역이 한 장씩이면 맞출 짝이 없음 → 결과처럼 말하지 않고 다시 고르게 안내
  const perZone = photos.reduce<Record<number, number>>((m, p) => ({ ...m, [p.zone]: (m[p.zone] ?? 0) + 1 }), {});
  const matched = photos.filter((p) => !p.is_ref && (perZone[p.zone] ?? 0) > 1).length;

  return (
    <div className="theme-light min-h-screen bg-bg" {...getRootProps()}>
      <input {...getInputProps()} />
      <header className="mx-auto flex h-16 max-w-[1120px] items-center justify-between px-6">
        <Link href="/login"><Logo /></Link>
        <Link href="/login" className="text-sm text-text-2 hover:text-text">로그인</Link>
      </header>
      <main className="mx-auto max-w-[1120px] px-6 pb-20 pt-6">
        <h1 className="font-display text-[34px] leading-tight tracking-[-0.02em]">
          {phase === "ready" ? (matched > 0 ? "같은 빛의 사진을 한 톤으로 맞췄어요" : "맞출 사진 짝을 찾지 못했어요") : "내 사진으로 먼저 해 보기"}
        </h1>
        <p className="mt-3 max-w-[62ch] text-md text-text-2">{COPY.try}</p>

        {(phase === "pick" || phase === "loading") && (
          <div className={`mt-10 grid place-items-center rounded-3xl border-2 border-dashed px-6 py-16 text-center transition-colors ${isDragActive ? "border-text bg-raised" : "border-line bg-panel"}`}>
            <p className="font-display text-[24px]">사진을 여기에 끌어다 놓으세요</p>
            <p className="mt-3 max-w-[52ch] text-sm leading-relaxed text-text-2">
              같은 결혼식에서 밝기·색이 들쭉날쭉한 카메라 JPG를 {max}장까지 골라 주세요. 같은 장소의 사진이 섞여 있으면 차이가 잘 보여요.
            </p>
            <Button className="mt-8 h-12 rounded-xl px-6 text-[15px]" onClick={open} disabled={phase === "loading"}>사진 고르기</Button>
            {err && <p role="alert" className="mt-5 text-sm text-danger-fg">{err}</p>}
            <p className="mt-8 text-xs text-text-3">{COPY.noTraining}</p>
          </div>
        )}

        {phase === "uploading" && st && (
          <div className="mt-10 max-w-md">
            <p className="text-sm tnum text-text-2">올리는 중 · {fmt.n(st.done)} / {fmt.n(st.total)}장</p>
            <Bar value={st.done / Math.max(st.total, 1)} className="mt-3" />
          </div>
        )}

        {phase === "analyzing" && (
          <div className="mt-10 max-w-md">
            <p className="flex items-center gap-2 text-sm text-text-2"><Loader2 className="size-4 animate-spin" />
              {status?.job?.state === "queued" ? "차례를 기다리는 중이에요" : status?.job?.message || "조명 구역을 나누는 중이에요"}</p>
            <Bar value={status?.job?.progress ?? 0} className="mt-3" />
            <p className="mt-4 text-sm text-text-3">보통 1분 안쪽이에요.</p>
          </div>
        )}

        {phase === "failed" && (
          <div className="mt-10 max-w-lg rounded-2xl bg-raised px-5 py-4 text-sm">
            <p className="text-danger-fg">{status?.job?.error || err || "결과를 만들지 못했어요."}</p>
            <Button variant="secondary" className="mt-4 h-10 rounded-xl" onClick={removeNow}>다른 사진으로 다시 하기</Button>
          </div>
        )}

        {phase === "ready" && matched === 0 && (
          <div className="mt-6 max-w-[66ch] rounded-2xl bg-raised px-5 py-4 text-sm leading-relaxed text-text-2">
            올린 사진 {fmt.n(photos.length)}장이 모두 빛이 달라 각자 다른 조명 구역이 됐어요. 구역마다 기준 컷 한 장에 나머지를 맞추는 방식이라, 같은 장소에서 연달아 찍은 사진을 골라야 차이가 보여요.
            <div><Button variant="secondary" className="mt-4 h-10 rounded-xl" onClick={removeNow}>다른 사진으로 다시 하기</Button></div>
          </div>
        )}
        {phase === "ready" && matched > 0 && (
          <>
            <p className="mt-6 max-w-[66ch] text-sm leading-relaxed text-text-2">
              조명 구역 {fmt.n(status?.zones ?? 0)}개로 나누고, 구역마다 엔진이 고른 기준 컷 한 장에 나머지 사진의 밝기와 색을 맞췄어요.
              보정값은 넣지 않은 자동 결과예요. 가입하면 구역마다 기준 컷을 작가님 색으로 보정하고, 손본 40~50장을 배워 결혼식 전체에 옮겨요.
            </p>
            <div className="mt-8 grid gap-8 md:grid-cols-2">
              {shown.map((p) => (
                <figure key={p.id}>
                  <ReactCompareSlider className="overflow-hidden rounded-2xl" style={{ aspectRatio: "3 / 2" }}
                    itemOne={<ReactCompareSliderImage src={trialRenderUrl(p.id, "before")} alt="카메라 원본" />}
                    itemTwo={<ReactCompareSliderImage src={trialRenderUrl(p.id, "after")} alt="톤 맞춤" />} />
                  <figcaption className="mt-2 flex justify-between gap-3 text-xs text-text-3">
                    <span>← 카메라 원본</span>
                    <span className="truncate">{p.name} · 구역 {p.zone + 1}{p.is_ref ? " 기준 컷" : ""}</span>
                    <span>{p.is_ref ? "기준 컷(그대로) →" : "톤 맞춤 →"}</span>
                  </figcaption>
                </figure>
              ))}
            </div>
            <div className="mt-12 flex flex-wrap items-center gap-4 rounded-3xl bg-panel p-7 shadow-soft">
              <div className="min-w-0 flex-1">
                <p className="font-display text-[22px]">결혼식 전체로 해 볼까요?</p>
                <p className="mt-1 text-sm text-text-2">{COPY.trial} {COPY.noPay}</p>
              </div>
              <Button className="h-12 rounded-xl px-6 text-[15px]" render={<Link href="/login?mode=signup" />} nativeButton={false}>가입하고 시작하기</Button>
            </div>
            <p className="mt-6 text-sm text-text-3">
              {deleteAt && `이 사진들은 ${deleteAt}에 자동으로 지워져요. `}
              <button className="underline underline-offset-4 hover:text-text" onClick={removeNow}>지금 지우기</button>
            </p>
          </>
        )}
      </main>
    </div>
  );
}
