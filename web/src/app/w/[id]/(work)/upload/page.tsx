"use client";
// ③ 업로드: 화면 전체가 드롭 영역. 2026-12-08: 파일 이름 안내 한 줄 고정(설계 3-4 — 원본과 이름이 같아야 신랑·신부 셀렉을 바로 찾음). 장수·용량·남은 시간, 업로드 중에만 탭 닫기 경고, 실패는 묶어서. DESIGN.md 12절
import { useParams, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useDropzone } from "react-dropzone";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { Bar } from "@/components/app/bits";
import { BrandImg } from "@/components/app/bits";
import { NameGuideDialog } from "@/components/app/name-guide";
import { ArrowLeft } from "lucide-react";
import { api, ApiError, COPY, fmt } from "@/lib/api";
import { LIST } from "@/lib/entry";
import { pickJpegs, sameNameCount, uploadAll, type UploadState } from "@/lib/upload";
import { useWedding } from "@/lib/hooks";

export default function UploadPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const w = useWedding(id);
  const [st, setSt] = useState<UploadState | null>(null);
  const [elapsed, setElapsed] = useState(0);   // 남은 시간 계산용(렌더 중 Date.now()를 부르지 않게 진행 알림 때 잼)
  const onProgress = (s: UploadState) => { setSt(s); setElapsed((Date.now() - s.startedAt) / 1000); };
  const [err, setErr] = useState<string | null>(null);
  const [dup, setDup] = useState(0);   // 이름이 같아 한 장만 올린 사진 수
  const abort = useRef<AbortController | null>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const busy = !!st && !st.finished;
  const stopped = !!st && st.finished && st.done + st.failed.length < st.total;   // 멈추기를 눌러 일부만 올라감

  // 업로드 중에만 탭 닫기 경고
  useEffect(() => {
    if (!busy) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [busy]);
  useEffect(() => { document.title = busy && st ? `(${Math.round((st.done / Math.max(st.total, 1)) * 100)}%) 업로드 중` : "업로드 · 한톤"; }, [busy, st]);

  async function start(files: File[]) {
    const jpgs = pickJpegs(files);
    setErr(null);
    setDup(sameNameCount(files));
    if (!jpgs.length) { setErr("JPG 사진이 없어요. 카메라 JPG 파일(.jpg)을 골라 주세요."); return; }
    if (jpgs.length > 2500) { setErr(`결혼식 1건은 2,500장까지예요. 지금 ${fmt.n(jpgs.length)}장이에요.`); return; }
    const ac = new AbortController();
    abort.current = ac;
    try {
      // 다 올라가도 분석을 저절로 시작하지 않음 — 카메라 두 대·서브 작가 폴더를 이어서 올릴 틈이 없었음(2026-12-08 사용성 시험).
      // 작가가 '분석 시작'을 눌러야 시작(설명서와 같은 순서).
      await uploadAll(id, jpgs, onProgress, ac.signal);
      await qc.invalidateQueries({ queryKey: ["wedding", id] });
    } catch (x) { setErr(x instanceof ApiError ? x.message : "업로드를 시작하지 못했어요"); setSt(null); }
  }

  const [starting, setStarting] = useState(false);   // '분석 시작'을 두 번 눌러 409 빨간 글이 잠깐 뜨지 않게
  async function analyze() {
    if (starting) return;
    setStarting(true);
    try {
      await api.analyze(id);
      await qc.invalidateQueries({ queryKey: ["wedding", id] });
      router.push(`/w/${id}/processing`);
    } catch (x) { setErr(x instanceof ApiError ? x.message : "분석을 시작하지 못했어요"); setStarting(false); }
  }

  const stg = w.data?.wedding.stage;
  const failed = stg === "analyze_failed";   // 분석이 실패하면 사진을 더 올리고 다시 분석할 수 있음(2026-12-09)
  const started = !!stg && stg !== "uploading" && !failed;   // 분석을 시작한 뒤에는 더 올릴 수 없음(서버도 409) → '분석 시작' 대신 안내
  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    onDrop: (files) => start(files), noClick: true, noKeyboard: true, disabled: busy || started,
    accept: { "image/jpeg": [".jpg", ".jpeg"] }, useFsAccessApi: false,
  });

  const sent = st ? st.done - st.skipped : 0;   // 이번에 실제로 올린 장수(건너뛴 것 빼고) — 남은 시간 계산용
  const rate = st && sent > 0 ? sent / elapsed : 0;
  const remain = st && rate > 0 ? Math.max(0, (st.total - st.done - st.failed.length) / rate) : null;
  const already = w.data?.wedding.uploaded ?? 0;
  const planned = w.data?.wedding.planned ?? 0;
  const missing = Math.max(0, planned - already);   // 새로고침·창 닫기로 덜 올라간 장수(6차: 712/1,342장에서 '이대로 처리 시작'만 보였음)
  const [confirmPartial, setConfirmPartial] = useState(false);

  return (
    <div {...getRootProps()} className="relative flex h-full items-center px-[12%] py-8">
      <input {...getInputProps()} />
      <input ref={folderInput} type="file" className="hidden" multiple
        {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
        // 고른 뒤 칸을 비움: 안 비우면 멈춘 뒤 같은 폴더를 다시 골랐을 때 '바뀐 것 없음'으로 보고 아무 일도 안 일어남(2026-12-08 점검)
        onChange={(e) => { const fs = e.target.files ? Array.from(e.target.files) : []; e.target.value = ""; if (fs.length) start(fs); }} />

      {/* 끌어다 놓는 동안 화면 가장자리에 흰 선 하나 */}
      {isDragActive && <div aria-hidden className="pointer-events-none absolute inset-4 rounded-2xl border-2 border-dashed border-text/50 bg-raised/40" />}
      <div className="grid w-full max-w-[1000px] items-center gap-14 md:grid-cols-[1fr_320px]">
        {!st ? (
          <div>
            <BackLink />
            <p className="text-sm text-text-3">업로드</p>
            <h1 className="mt-3 text-[32px] font-semibold leading-tight tracking-[-0.02em]">
              {started ? "사진 분석을 시작했어요" : isDragActive ? "놓으면 올리기 시작해요" : "촬영 폴더를 이 화면에 끌어다 놓으세요"}
            </h1>
            <p className="mt-3 text-md text-text-2">카메라 JPG만 올려요. 브라우저가 긴 변 2400px로 줄이고 촬영 정보는 그대로 붙여서 올려요.</p>
            {!started && (   // 분석을 시작한 뒤에는 더 올릴 수 없음(서버 409) → 고르기 버튼을 숨김(2026-12-09)
              <div className="mt-8 flex items-center gap-3">
                <Button className="h-11 rounded-xl px-5 text-[15px]" onClick={() => folderInput.current?.click()}>폴더 고르기</Button>
                <Button variant="ghost" className="h-10 px-4 text-[15px] text-text-2" onClick={open}>사진만 고르기</Button>
              </div>
            )}
            <NameNote />
            {failed ? (
              <p className="mt-8 border-t border-line pt-4 text-sm text-text-2">
                사진 분석이 실패했어요. 빠진 사진이 있으면 더 올린 뒤 다시 분석해요. 이미 올린 {fmt.n(already)}장은 그대로 있어요.{" "}
                <button className="font-medium text-text underline underline-offset-4" disabled={starting} onClick={analyze}>다시 분석</button>
              </p>
            ) : started ? (
              <p className="mt-8 border-t border-line pt-4 text-sm text-text-2">
                {fmt.n(already)}장으로 분석을 시작했어요. 분석을 시작하면 사진을 더 올릴 수 없어요.{" "}
                <a className="font-medium text-text underline underline-offset-4" href={`/w/${id}/processing`}>분석 화면으로</a>
              </p>
            ) : already > 0 && missing > 0 ? (
              <div className="mt-8 border-t border-line pt-4 text-sm">
                <p className="text-warn-fg">
                  {fmt.n(planned)}장 중 {fmt.n(already)}장만 올라갔어요. 같은 폴더를 다시 넣으면 나머지 {fmt.n(missing)}장만 이어서 올려요.
                </p>
                {!confirmPartial ? (
                  <button className="mt-2 text-text-3 underline underline-offset-4" onClick={() => setConfirmPartial(true)}>{fmt.n(already)}장만으로 분석 시작</button>
                ) : (
                  <p className="mt-2 text-text-2">
                    분석을 시작하면 빠진 {fmt.n(missing)}장은 더 올릴 수 없어요.{" "}
                    <button className="font-medium text-danger-fg underline underline-offset-4" disabled={starting} onClick={analyze}>그래도 {fmt.n(already)}장으로 시작</button>
                    {" · "}
                    <button className="text-text-2 underline underline-offset-4" onClick={() => setConfirmPartial(false)}>취소</button>
                  </p>
                )}
              </div>
            ) : already > 0 && (
              <p className="mt-8 border-t border-line pt-4 text-sm text-text-2">
                {planned > 0 ? `${fmt.n(already)}장 모두 올렸어요.` : `이미 ${fmt.n(already)}장 올렸어요.`}{" "}
                <button className="font-medium text-text underline underline-offset-4" disabled={starting} onClick={analyze}>분석 시작</button>
              </p>
            )}
            {err && <p role="alert" className="mt-5 text-sm text-danger-fg">{err}</p>}
          </div>
        ) : (
          <div>
            {!busy && <BackLink />}
            <p className="text-sm text-text-3">업로드</p>
            <h1 className="mt-3 text-[32px] font-semibold leading-tight tracking-[-0.02em]">
              {st.finished ? (stopped ? "올리다 멈췄어요" : st.failed.length ? "몇 장은 확인이 필요해요" : "다 올렸어요") : "올리는 중"}
            </h1>
            <div className="mt-8 flex items-baseline justify-between tnum">
              <span><span className="text-[40px] font-semibold leading-none">{fmt.n(st.done)}</span><span className="ml-2 text-md text-text-3">/ {fmt.n(st.total)}장</span></span>
              <span className="text-sm text-text-2">
                {(st.bytesDone / 1e6).toFixed(0)}MB{!st.finished && remain !== null ? ` · ${remain < 60 ? "1분 안에 끝나요" : `약 ${Math.ceil(remain / 60)}분 남음`}` : ""}
              </span>
            </div>
            <Bar value={(st.done + st.failed.length) / Math.max(st.total, 1)} className="mt-4" />
            {st.skipped > 0 && <p className="mt-4 text-sm text-text-2">이미 올라간 {fmt.n(st.skipped)}장은 건너뛰고 나머지만 올려요.</p>}
            {!st.finished && <p className="mt-4 text-sm text-text-2">업로드가 끝날 때까지 이 창을 열어 두세요. 그다음 사진 분석은 창을 닫아도 계속돼요.</p>}
            {stopped && <p className="mt-4 text-sm text-text-2">같은 폴더를 다시 올리면 이어서 올라가요. 분석을 시작하면 사진을 더 올릴 수 없어요.</p>}
            {st.finished && !stopped && st.done > 0 && (
              <p className="mt-4 text-sm leading-relaxed text-text-2">
                다른 카메라나 폴더가 더 있으면 <b className="font-medium text-text">다른 폴더 더 올리기</b>로 이어서 올려 주세요.
                다 올렸으면 <b className="font-medium text-text">분석 시작</b>을 눌러요. 분석을 시작하면 사진을 더 올릴 수 없어요.
              </p>
            )}
            {dup > 0 && (
              <p className="mt-4 text-sm text-warn-fg">이름이 같은 사진 {fmt.n(dup)}장은 한 장만 올렸어요. 폴더가 달라도 파일 이름이 같으면 한 장으로 봐요 — 카메라 두 대가 같은 번호를 쓰면 한쪽 이름을 바꿔 다시 올려 주세요.</p>
            )}
            {st.noExif > 0 && (
              <p className="mt-4 text-sm text-warn-fg">촬영 정보(EXIF)가 없는 사진 {fmt.n(st.noExif)}장 — 장면을 나눌 때 빠질 수 있어요.</p>
            )}
            {st.failed.length > 0 && (
              <details className="mt-5 border-t border-line pt-3 text-sm">
                <summary className="cursor-pointer text-danger-fg">{fmt.n(st.failed.length)}장을 올리지 못했어요 · 목록 보기</summary>
                <ul className="mt-2 max-h-40 space-y-1 overflow-auto text-text-2">
                  {st.failed.map((f) => <li key={f.name}><span className="text-text">{f.name}</span> — {f.reason}</li>)}
                </ul>
              </details>
            )}
            <div className="mt-8 flex items-center gap-3">
              {busy ? (
                <Button variant="ghost" className="h-10 px-4 text-text-2" onClick={() => abort.current?.abort()}>멈추기</Button>
              ) : (
                <>
                  <Button className="h-10 px-5 text-[15px]" disabled={st.done === 0 || starting} onClick={analyze}>
                    {st.failed.length || stopped ? `${fmt.n(st.done)}장으로 분석 시작` : "분석 시작"}
                  </Button>
                  <Button variant="ghost" className="h-10 px-4 text-text-2" onClick={() => setSt(null)}>다른 폴더 더 올리기</Button>
                </>
              )}
            </div>
            {err && <p role="alert" className="mt-4 text-sm text-danger-fg">{err}</p>}
            {!busy && <NameNote />}
          </div>
        )}
        <BrandImg name="upload-stack.jpg" alt="" className="hidden aspect-[4/3] w-full max-w-[320px] rounded-[18px] md:block" />
      </div>
      <p className="absolute bottom-5 left-6 right-6 text-xs text-text-3">{COPY.payWhen} {COPY.retention} {COPY.noTraining}</p>
    </div>
  );
}

/** 결혼식 목록으로(올리는 중에는 숨김 — 나가면 업로드가 멈춤) */
function BackLink() {
  return (
    <Link href={LIST} className="-ml-2 mb-6 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm text-text-2 hover:bg-hover hover:text-text">
      <ArrowLeft className="size-4" aria-hidden />내 결혼식
    </Link>
  );
}

/** 파일 이름 안내. '자세히'는 사용 설명서 전체로 가지 않고 이 내용만 창으로 보여 줌(2026-12-08 대표님 요청) */
function NameNote() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <p className="mt-6 flex items-start gap-2 rounded-lg bg-raised px-3.5 py-2.5 text-[13px] leading-relaxed text-text-2">
        <span aria-hidden className="mt-[7px] size-1.5 shrink-0 rounded-full bg-warn-fg" />
        <span>
          카메라가 붙인 이름 그대로 올려 주세요. 원본과 이름이 같아야 신랑·신부가 고른 사진의 원본을 바로 찾을 수 있어요.{" "}
          <button type="button" onClick={() => setOpen(true)} className="font-medium text-text underline underline-offset-4">자세히 →</button>
        </span>
      </p>
      <NameGuideDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
