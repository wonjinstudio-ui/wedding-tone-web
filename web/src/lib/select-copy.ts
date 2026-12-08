// 신랑·신부가 고른 사진을 라이트룸으로 넘기는 복사 문구(2026-12-08 개편). import 없는 순수 함수 — web/test/select-copy.test.ts가 확인
// 라이트룸 라이브러리 텍스트 필터(파일 이름 · 포함)는 공백으로 나눈 낱말 중 하나라도 맞으면 보여 줌 → 확장자를 뗀 이름을 공백으로 이음.
type P = { name: string; picked: boolean; note?: string };

const stem = (name: string) => (name.lastIndexOf(".") > 0 ? name.slice(0, name.lastIndexOf(".")) : name);
const byName = (a: P, b: P) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

/** 하트 누른 사진만, 확장자 뗀 이름을 이름순으로 공백 하나로 이음 */
export function lightroomNames(picks: P[]): string {
  return picks.filter((p) => p.picked).sort(byName).map((p) => stem(p.name)).join(" ");
}

/** 하트 또는 메모가 있는 사진을 이름순으로 한 줄에 하나: "IMG_6978 — 메모" (메모 없으면 이름만) */
export function notesList(picks: P[]): string {
  return picks
    .map((p) => ({ ...p, note: (p.note ?? "").trim() }))
    .filter((p) => p.picked || p.note)
    .sort(byName)
    .map((p) => (p.note ? `${stem(p.name)} — ${p.note}` : stem(p.name)))
    .join("\n");
}
