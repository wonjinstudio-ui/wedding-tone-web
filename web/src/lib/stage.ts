// 결혼식 목록 줄의 단계 문구(2026-12-08 개편). import 없는 순수 함수 — web/test/stage.test.ts가 확인
export type StageKey = "uploading" | "analyzing" | "analyze_failed" | "editing" | "learning" | "exporting" | "exported" | "link_only" | "deleting";
export type StageTone = "good" | "busy" | "warn" | "bad" | "idle";
export type StageInput = {
  stage: StageKey; job?: { progress?: number } | null;
  share_submitted_at?: string | null; share_picked?: number;
};

const TEXT: Record<StageKey, [string, StageTone]> = {
  uploading: ["올리기 전", "idle"],
  analyzing: ["사진 분석하는 중", "busy"],
  analyze_failed: ["사진 분석 실패", "bad"],
  editing: ["보정할 차례", "warn"],
  learning: ["나머지 사진에 적용하는 중", "busy"],
  exporting: ["다운로드 파일 만드는 중", "busy"],
  exported: ["다운로드할 수 있어요", "good"],
  link_only: ["보관 끝 · 신랑·신부 링크만 열림", "idle"],
  deleting: ["지우는 중", "idle"],
};

export function stageLine(w: StageInput): { text: string; tone: StageTone; progress?: number } {
  if (w.share_submitted_at) return { text: `신랑·신부 셀렉 완료 · ${(w.share_picked ?? 0).toLocaleString("ko-KR")}장`, tone: "good" };
  const [text, tone] = TEXT[w.stage];
  const p = w.job?.progress;
  if ((w.stage === "analyzing" || w.stage === "exporting") && typeof p === "number") {
    return { text: `${text} · ${Math.round(p * 100)}%`, tone, progress: p };
  }
  return { text, tone };
}
