"use client";
// ⌘Z(윈도우 Ctrl+Z) 되돌리기 · ⌘⇧Z / Ctrl+Y 다시 하기(2026-12-09 베타 의견). 기록 방식은 lib/undo.ts
import { useEffect, useRef, useSyncExternalStore } from "react";
import { isTyping } from "@/components/app/photo-stage";
import { UndoHistory } from "@/lib/undo";

/** key: 장면·사진처럼 기록을 따로 둘 단위. value: 지켜볼 값. apply: 되돌린 값을 화면 상태에 넣는 함수 */
export function useUndo<T>(key: string | null, value: T | null, apply: (v: T) => void) {
  const h = useRef<UndoHistory<T> | null>(null);
  if (h.current == null) h.current = new UndoHistory<T>(600);
  const applyRef = useRef(apply);
  useEffect(() => { applyRef.current = apply; });
  const json = value == null ? null : JSON.stringify(value);
  useEffect(() => {
    if (key != null && json != null) h.current!.observe(key, JSON.parse(json) as T, Date.now());
  }, [key, json]);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || key == null || isTyping(e)) return;
      const redo = (e.code === "KeyZ" && e.shiftKey) || (e.code === "KeyY" && e.ctrlKey && !e.shiftKey);
      if (e.code !== "KeyZ" && !redo) return;
      e.preventDefault(); e.stopPropagation();
      const v = redo ? h.current!.redo(key) : h.current!.undo(key);
      if (v !== undefined) applyRef.current(v);
    };
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, [key]);
}

/** 화면에 보여 줄 되돌리기 키 이름: 맥 '⌘Z', 그 밖 'Ctrl+Z'(서버 그림은 맥 기준) */
export function useUndoKeyLabel() {
  const mac = useSyncExternalStore(() => () => {}, () => /Mac|iPhone|iPad/.test(navigator.userAgent), () => true);
  return mac ? "⌘Z" : "Ctrl+Z";
}
