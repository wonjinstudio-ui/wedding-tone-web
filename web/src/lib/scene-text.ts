// 장면 설명: 빛의 색(색온도) + 이 결혼식 안에서 밝은지 어두운지. 촬영 시각은 화면에서 따로 붙임.
// 2026-12-08 사용성 시험: 색온도만 보고 '낮 빛'이라 했는데 실제는 어두운 예식장(LED 조명), 같은 이름이 두 번씩 나왔음 → 빛의 '출처'는 말하지 않고 색만.
// 2026-12-08: 소니·후지필름 JPG는 색온도 기록이 없어 장면 색온도가 null → 색 말은 빼고 밝기만(예전엔 null < 3600이라 모두 '노란 조명').
// import 없는 순수 함수 — web/test/scene-text.test.ts가 확인

type SceneLight = { cct: number | null; ev?: number | null };

export const lightText = (k: number) => (k < 3600 ? "노란 조명" : k < 4600 ? "따뜻한 빛" : k < 5800 ? "흰 빛" : "푸른 빛");

export function sceneText(z: SceneLight, all: SceneLight[]): string {
  const evs = all.map((x) => x.ev).filter((v): v is number => v != null).sort((a, b) => a - b);
  const med = evs.length ? evs[Math.floor(evs.length / 2)] : null;
  const bright = z.ev == null || med == null ? "" : z.ev <= med - 1 ? "어두운 곳" : z.ev >= med + 1 ? "밝은 곳" : "";
  if (z.cct == null) return bright || "보통 밝기";
  return bright ? `${lightText(z.cct)} · ${bright}` : lightText(z.cct);
}
