// 신랑·신부 현황(2026-12-09 대표님: 보낸 뒤 작가가 지금 상황을 알 수 있게, 열어 봤는지까지).
// 내 결혼식 목록 줄과 '신랑·신부' 페이지가 같은 말을 쓰도록 한 곳에.

export type CoupleInput = { open: boolean; opened_at: string | null; picked: number; limit: number | null; submitted_at: string | null };

export const COUPLE_STEPS = ["링크 보냄", "열어 봄", "고르는 중", "다 골랐어요"] as const;

/** 지금 단계(0~3). 링크가 없고 셀렉도 안 끝났으면 null. 링크를 새로 바꿔 아직 안 열었어도 예전 하트가 있으면 '고르는 중' */
export function coupleStep(c: CoupleInput): 0 | 1 | 2 | 3 | null {
  if (c.submitted_at) return 3;
  if (!c.open) return null;
  if (c.picked > 0) return 2;
  return c.opened_at ? 1 : 0;
}

export function coupleLine(c: CoupleInput): string | null {
  const n = (v: number) => v.toLocaleString("ko-KR");
  switch (coupleStep(c)) {
    case 3: return `신랑·신부 셀렉 완료 · ${n(c.picked)}장`;
    case 2: return `신랑·신부 고르는 중 · ${c.limit != null ? `${n(c.picked)} / ${n(c.limit)}장` : `${n(c.picked)}장`}`;
    case 1: return "신랑·신부가 링크를 열어 봤어요";
    case 0: return "신랑·신부 링크 보냄 · 아직 안 열어 봤어요";
    default: return null;
  }
}

/** 목록 줄 점 색(lib/stage.ts의 StageTone과 같은 이름): 다 고르면 초록, 고르거나 열어 보는 중이면 진행, 안 열었으면 회색 */
export function coupleTone(c: CoupleInput): "good" | "busy" | "idle" {
  const s = coupleStep(c);
  return s === 3 ? "good" : s === 1 || s === 2 ? "busy" : "idle";
}

/** 결혼식 목록 줄의 값 → 현황 입력 */
export function coupleOf(w: { share_open?: boolean; share_opened_at?: string | null; share_picked?: number; share_limit?: number | null; share_submitted_at?: string | null }): CoupleInput {
  return { open: !!w.share_open, opened_at: w.share_opened_at ?? null, picked: w.share_picked ?? 0, limit: w.share_limit ?? null, submitted_at: w.share_submitted_at ?? null };
}

/** '방금' · 'N분 전' · 'N시간 전' · 'N일 전' */
export function ago(iso: string, now = Date.now()): string {
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (s < 60) return "방금";
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  return `${Math.floor(s / 86400)}일 전`;
}
