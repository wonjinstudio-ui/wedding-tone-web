"use client";
// 미리보기 요청 큐 (DESIGN.md 8절): 진행 중 1개 + 대기 1개(최신 값). 늦게 온 옛 응답은 버린다.
// 새 그림이 올 때까지 이전 그림을 그대로 두고(스피너 없음), 도착하면 바꾼다.
import { useEffect, useRef, useState } from "react";
import { renderWith, type LookSpec, type Settings } from "./api";

type Body = { settings?: Partial<Settings>; look?: LookSpec; mode?: string; edge?: number; delta?: [number, number, number] };

export function usePreview(weddingId: string, pid: number | null, body: Body) {
  // 그림과 함께 '어느 사진의 그림인지'를 들고 있음: 사진이 바뀌면 이전 사진의 그림은 보여 주지 않는다
  // (2026-11-23: Enter 뒤 번호·값은 다음 사진인데 그림은 이전 사진이라 안 본 사진이 저장되던 문제)
  const [shown, setShown] = useState<{ url: string; pid: number } | null>(null);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);   // 마지막 요청이 실패한 key(그림을 못 만들었을 때 화면이 알려 주게)
  const [retry, setRetry] = useState(0);
  const st = useRef({ inFlight: false, queued: null as null | { pid: number; body: Body; seq: number }, seq: 0, shown: 0 });
  const key = pid === null ? "" : JSON.stringify([pid, body]);
  // 화면을 떠나면(장면을 옮겨 아래 줄 사진이 바뀔 때 등) 마지막 그림 주소를 풀고, 늦게 온 응답은 버림(2026-12-09)
  const alive = useRef(true);
  const last = useRef<string | null>(null);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; if (last.current) URL.revokeObjectURL(last.current); last.current = null; };
  }, []);

  useEffect(() => {
    if (pid === null) return;
    const s = st.current;
    const job = { pid, body, seq: ++s.seq };
    const run = async (j: typeof job) => {
      s.inFlight = true; setPending(true);
      try {
        const blob = await renderWith(weddingId, j.pid, j.body as Parameters<typeof renderWith>[2]);
        if (j.seq === s.seq) setFailed(null);
        if (j.seq > s.shown && alive.current) {      // 더 새 그림이 이미 나왔거나 화면을 떠났으면 버림
          s.shown = j.seq;
          const u = URL.createObjectURL(blob);
          last.current = u;
          setShown((old) => { if (old) setTimeout(() => URL.revokeObjectURL(old.url), 1000); return { url: u, pid: j.pid }; });
        }
      } catch { if (j.seq === s.seq && !s.queued) setFailed(JSON.stringify([j.pid, j.body])); }   // 가장 최근 요청이 실패했을 때만
      s.inFlight = false;
      const q = s.queued; s.queued = null;
      if (q) run(q); else setPending(false);
    };
    if (s.inFlight) s.queued = job; else run(job);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, weddingId, retry]);

  return { url: shown && shown.pid === pid ? shown.url : null, pending, error: failed !== null && failed === key, retry: () => setRetry((n) => n + 1) };
}

/** 다음 사진 미리 받아 두기(브라우저 캐시) */
export function prefetchImage(src: string) {
  const i = new Image();
  i.decoding = "async";
  i.src = src;
}
