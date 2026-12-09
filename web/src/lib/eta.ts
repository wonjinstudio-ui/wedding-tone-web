// 다운로드 남은 시간(2026-12-09 대표님 요청). 남은 시간 ≈ 지난 시간 × (남은 몫 ÷ 한 몫).
// 처음 몇 초(연사 묶음 색온도 계산)는 진행률이 거의 안 움직여서, 2% 넘고 20초 지난 뒤부터 계산함.
// 지난 시간은 서버 시계로 잰 값(elapsed_s) — 작가 컴퓨터 시계가 틀려도 맞게.
const MIN_PROGRESS = 0.02;
const MIN_ELAPSED_S = 20;

export function remainingMin(progress: number, elapsedS: number | null | undefined): number | null {
  if (elapsedS == null || progress < MIN_PROGRESS || elapsedS < MIN_ELAPSED_S) return null;
  if (progress >= 1) return 1;
  return Math.max(1, Math.ceil((elapsedS * (1 - progress)) / progress / 60));
}

export function etaText(min: number | null): string {
  if (min == null) return "남은 시간 계산 중";
  if (min <= 1) return "1분 안에 끝나요";
  if (min < 60) return `약 ${min}분 남았어요`;
  const h = Math.floor(min / 60), m = min % 60;
  return `약 ${h}시간${m ? ` ${m}분` : ""} 남았어요`;
}
