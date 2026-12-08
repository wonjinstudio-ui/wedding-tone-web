"use client";
// 가입 전 체험(2026-12-08, 28번 배울 점 1): 로그인 없이 JPG 10장까지 → 장면 나누기 → 장면마다 자동으로 고른 기준 사진에
// 나머지를 맞춘 결과를 '카메라 원본 / 톤 맞춤' 비교로. 다운로드 없음, 1시간 뒤 자동 삭제. useMe를 쓰지 않음(로그인 화면으로 보내지 않게).
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useDropzone } from "react-dropzone";
import { ReactCompareSlider, ReactCompareSliderImage } from "react-compare-slider";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Bar } from "@/components/app/bits";
import { OuterShell } from "@/components/app/outer-shell";
import { api, ApiError, COPY, fmt, trialRenderUrl, type TrialStatus } from "@/lib/api";
import { LIST } from "@/lib/entry";
import { pickJpegs, uploadAll, type UploadState } from "@/lib/upload";
import { checkTrial, needsWarning, readPhotoMeta, type TrialCheck } from "@/lib/trial-check";

type Phase = "loading" | "pick" | "checking" | "confirm" | "uploading" | "analyzing" | "ready" | "failed";

export default function TryPage() {
  const [phase, setPhase] = useState<Phase>("loading");
  const [st, setSt] = useState<UploadState | null>(null);
  const [status, setStatus] = useState<TrialStatus | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  // 올리기 전 확인: 맞출 짝이 없을 것 같으면 먼저 묻고, 고른 사진은 여기 잠시 둠
  const [pending, setPending] = useState<{ files: File[]; check: TrialCheck } | null>(null);
  const max = status?.trial.max_photos ?? 10;
  // 로그인한 작가가 보면 '가입하고 시작하기' 대신 '새 결혼식 만들기'(2026-12-08 사용성 시험). 실패해도 로그인 화면으로 보내지 않음
  const me = useQuery({ queryKey: ["me"], queryFn: api.me, retry: false });
  const signedIn = !!me.data?.user;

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
    // 올리기 전에 촬영 정보만 읽어 봄(앞부분 256KB). 기다리고 나서야 '맞출 짝 없음'을 보지 않게
    setPhase("checking");
    const metas = await Promise.all(jpgs.map(async (f) => readPhotoMeta(new Uint8Array(await f.slice(0, 256 * 1024).arrayBuffer()))))
      .catch(() => null);
    const check = metas ? checkTrial(metas) : null;
    if (check && needsWarning(check)) { setPending({ files: jpgs, check }); setPhase("confirm"); return; }
    await upload(jpgs);
  }

  async function upload(jpgs: File[]) {
    setPending(null);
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
    setStatus(null); setSt(null); setErr(null); setPending(null); setPhase("pick");
  }

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    onDrop: (files) => start(files), noClick: true, noKeyboard: true, disabled: phase !== "pick",
    accept: { "image/jpeg": [".jpg", ".jpeg"] }, useFsAccessApi: false,
  });

  const deleteAt = status ? new Date(status.trial.delete_at).toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" }) : null;
  const photos = status?.photos ?? [];
  // 사진마다 빛이 달라 장면이 한 장씩이면 맞출 짝이 없음 → 결과처럼 말하지 않고 다시 고르게 안내
  const perZone = photos.reduce<Record<number, number>>((m, p) => ({ ...m, [p.zone]: (m[p.zone] ?? 0) + 1 }), {});
  // 기준 사진이 아닌 사진(맞춘 결과가 보이는 것)을 먼저
  const shown = [...photos].sort((a, b) => Number((perZone[a.zone] ?? 0) === 1) - Number((perZone[b.zone] ?? 0) === 1) || Number(a.is_ref) - Number(b.is_ref) || a.zone - b.zone);
  const matched = photos.filter((p) => !p.is_ref && (perZone[p.zone] ?? 0) > 1).length;
  // 혼자인 장면(맞출 짝이 없어 그대로인 사진). 많으면 비교가 거의 안 보여서 안내(10장 중 9장이 '그대로'였던 사용성 시험)
  const alone = photos.filter((p) => (perZone[p.zone] ?? 0) === 1).length;
  // 엔진이 남긴 안내(예: 소니·후지필름은 시각·밝기로만 장면을 나눔). 결혼식 분석 화면(processing)과 같은 모양
  const notes = [
    ...(status?.nowb ? ["이 카메라 JPG에는 색온도 기록이 없어 촬영 시각과 밝기로 장면을 나눴어요. 조명이 다른 사진이 한 장면에 섞일 수 있어요."] : []),
    ...(status?.warnings ?? []),
  ];
  const warnList = notes.length
    ? <ul className="mt-4 max-w-[66ch] space-y-1 text-sm text-warn-fg">{notes.map((w) => <li key={w}>{w}</li>)}</ul>
    : null;

  return (
    <OuterShell width="wide" themeToggle={false}>
      <div {...getRootProps()} className="pt-12">
      <input {...getInputProps()} />
        <h1 className="text-[32px] font-bold leading-tight tracking-[-0.03em] sm:text-[40px]">
          {phase === "ready" ? (matched > 0 ? "같은 빛의 사진을 한 톤으로 맞췄어요" : "맞출 사진 짝을 찾지 못했어요") : "내 사진으로 먼저 해 보기"}
        </h1>
        <p className="mt-3 max-w-[62ch] text-md text-text-2">{signedIn ? COPY.trySignedIn : COPY.try}</p>

        {(phase === "pick" || phase === "loading" || phase === "checking") && (
          <div className={`mt-10 grid place-items-center rounded-[18px] border-2 border-dashed px-6 py-16 text-center transition-colors ${isDragActive ? "border-text bg-raised" : "border-line-strong/40 bg-panel"}`}>
            <p className="text-[22px] font-bold tracking-[-0.02em]">사진을 여기에 끌어다 놓으세요</p>
            <p className="mt-3 max-w-[52ch] text-sm leading-relaxed text-text-2">
              카메라 JPG를 {max}장까지 골라 주세요. <b className="font-semibold text-text">한 장소에서 연달아 찍은 사진을 5장쯤씩</b> 넣어야 차이가 보여요.
              예: 본식 홀 5장 + 야외 5장. 장소마다 한 장씩이면 맞출 짝이 없어요.
            </p>
            <Button className="mt-8 h-12 rounded-xl px-6 text-[15px]" onClick={open} disabled={phase !== "pick"}>{phase === "checking" ? "사진 살펴보는 중…" : "사진 고르기"}</Button>
            {err && <p role="alert" className="mt-5 text-sm text-danger-fg">{err}</p>}
            <p className="mt-8 text-xs text-text-3">{COPY.noTraining}</p>
          </div>
        )}

        {phase === "confirm" && pending && (
          <div role="alert" className="mt-10 max-w-[66ch] rounded-[14px] bg-raised px-5 py-4 text-sm leading-relaxed text-text-2">
            <p className="text-md font-semibold text-text">
              {pending.check.paired < 2 || pending.check.noExif > 0 || pending.check.unsupported > 0 ? "이대로면 맞출 사진 짝이 없을 수 있어요" : "올리기 전에 알려 드려요"}
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {pending.check.paired < 2 && pending.check.total - pending.check.noExif - pending.check.unsupported > 0 && (
                <li>고른 사진이 서로 5분 넘게 떨어져 찍혔어요. 한톤은 같은 빛에서 연달아 찍은 사진끼리 맞춰서, 장소마다 한 장씩이면 바뀌는 게 없어요.</li>
              )}
              {pending.check.noExif > 0 && (
                <li>촬영 정보가 없는 사진 {fmt.n(pending.check.noExif)}장 — 보정 프로그램에서 내보냈거나 메신저로 받은 사진 같아요. 카메라에서 나온 JPG 그대로 골라 주세요.</li>
              )}
              {pending.check.unsupported > 0 && (
                <li>아직 분석하지 못하는 기기의 사진 {fmt.n(pending.check.unsupported)}장(휴대폰 등) — 카메라에서 나온 JPG를 골라 주세요.</li>
              )}
              {pending.check.coarse > 0 && (
                <li>소니·후지필름 JPG {fmt.n(pending.check.coarse)}장 — 색온도 기록이 없어 장면이 덜 세밀하게 나뉠 수 있어요. 조명이 다른 사진이 한 장면에 섞일 수 있어요.</li>
              )}
            </ul>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button className="h-10 rounded-xl" onClick={() => { setPending(null); setPhase("pick"); }}>다시 고르기</Button>
              <Button variant="secondary" className="h-10 rounded-xl" onClick={() => upload(pending.files)}>그대로 올리기</Button>
            </div>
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
              {status?.job?.state === "queued" ? "차례를 기다리는 중이에요" : "사진을 분석하는 중이에요"}</p>
            <Bar value={status?.job?.progress ?? 0} className="mt-3" />
            <p className="mt-4 text-sm text-text-3">보통 1분 안쪽이에요.</p>
          </div>
        )}

        {phase === "failed" && (
          <div className="mt-10 max-w-lg rounded-[14px] bg-raised px-5 py-4 text-sm">
            <p className="text-danger-fg">{status?.job?.error || err || "결과를 만들지 못했어요."}</p>
            <Button variant="secondary" className="mt-4 h-10 rounded-xl" onClick={removeNow}>다른 사진으로 다시 하기</Button>
          </div>
        )}

        {phase === "ready" && matched === 0 && (
          <div className="mt-6 max-w-[66ch] rounded-[14px] bg-raised px-5 py-4 text-sm leading-relaxed text-text-2">
            올린 사진 {fmt.n(photos.length)}장이 모두 빛이 달라 각자 다른 장면이 됐어요. 장면마다 기준 사진 한 장에 나머지를 맞추는 방식이라, 같은 장소에서 연달아 찍은 사진을 골라야 차이가 보여요.
            <div><Button variant="secondary" className="mt-4 h-10 rounded-xl" onClick={removeNow}>다른 사진으로 다시 하기</Button></div>
          </div>
        )}
        {phase === "ready" && matched === 0 && warnList}
        {phase === "ready" && matched > 0 && (
          <>
            <p className="mt-6 max-w-[66ch] text-sm leading-relaxed text-text-2">
              장면 {fmt.n(status?.zones ?? 0)}개로 나누고, 장면마다 자동으로 고른 기준 사진 한 장에 나머지 사진의 밝기와 색을 맞췄어요.
              보정값은 넣지 않은 자동 결과예요. 가입하면 장면마다 기준 사진을 작가님 색으로 보정하고, 직접 맞춘 40~50장을 배워 결혼식 전체에 적용해요.
            </p>
            {warnList}
            {alone * 2 >= photos.length && (
              <div className="mt-5 max-w-[66ch] rounded-[14px] bg-raised px-5 py-4 text-sm leading-relaxed text-text-2">
                {fmt.n(photos.length)}장 중 {fmt.n(alone)}장은 빛이 혼자 달라 맞출 짝이 없어 그대로예요. 같은 장소에서 연달아 찍은 사진을 3장 이상씩 넣으면 차이가 더 잘 보여요.
                <div><Button variant="secondary" className="mt-3 h-9 rounded-xl" onClick={removeNow}>다른 사진으로 다시 하기</Button></div>
              </div>
            )}
            <div className="mt-8 grid gap-8 md:grid-cols-2">
              {shown.map((p) => (
                <figure key={p.id}>
                  <ReactCompareSlider className="overflow-hidden rounded-[14px]" style={{ aspectRatio: "3 / 2" }}
                    itemOne={<ReactCompareSliderImage src={trialRenderUrl(p.id, "before")} alt="카메라 원본" />}
                    itemTwo={<ReactCompareSliderImage src={trialRenderUrl(p.id, "after")} alt="톤 맞춤" />} />
                  <figcaption className="mt-2 flex justify-between gap-3 text-xs text-text-3">
                    <span>← 카메라 원본</span>
                    <span className="truncate">{p.name} · 장면 {p.zone + 1}{p.is_ref && perZone[p.zone] > 1 ? " 기준 사진" : ""}</span>
                    <span>{perZone[p.zone] === 1 ? "맞출 짝 없음(그대로) →" : p.is_ref ? "기준 사진(그대로) →" : "톤 맞춤 →"}</span>
                  </figcaption>
                </figure>
              ))}
            </div>
            <div className="mt-12 flex flex-wrap items-center gap-4 rounded-[18px] bg-panel p-7 shadow-card">
              <div className="min-w-0 flex-1">
                <p className="text-[22px] font-bold tracking-[-0.02em]">결혼식 전체로 해 볼까요?</p>
                <p className="mt-1 text-sm text-text-2">{COPY.trial} {COPY.noPay}</p>
              </div>
              {signedIn
                ? <Button className="h-12 rounded-xl px-6 text-[15px]" render={<Link href={`${LIST}?new=1`} />} nativeButton={false}>새 결혼식 만들기</Button>
                : <Button className="h-12 rounded-xl px-6 text-[15px]" render={<Link href="/login?mode=signup" />} nativeButton={false}>가입하고 시작하기</Button>}
            </div>
            <p className="mt-6 text-sm text-text-3">
              {deleteAt && `이 사진들은 ${deleteAt}에 자동으로 지워져요. `}
              <button className="underline underline-offset-4 hover:text-text" onClick={removeNow}>지금 지우기</button>
            </p>
          </>
        )}
      </div>
    </OuterShell>
  );
}
