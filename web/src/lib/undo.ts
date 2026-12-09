// ⌘Z / Ctrl+Z 되돌리기 기록(2026-12-09 베타 의견). 화면 상태를 바꾸지 않고 '값이 바뀌는 것'만 지켜봄:
// 잇따른 변경(gap ms 안에 이어진 드래그·화살표 연타)은 한 단계로 묶고, 그 단계 직전 값을 쌓아 둠. 장면(또는 사진)마다 따로.
const MAX = 100;

export class UndoHistory<T> {
  private seen = new Map<string, string>();      // 마지막으로 본 값(JSON)
  private undos = new Map<string, string[]>();
  private redos = new Map<string, string[]>();
  private lastAt = new Map<string, number>();    // 이 단계에서 마지막으로 바뀐 때
  private expect = new Map<string, string>();    // 되돌리기·다시 하기로 넣은 값(들어와도 새 단계가 아님)

  private gap: number;
  constructor(gap = 600) { this.gap = gap; }

  observe(key: string, value: T, now: number): void {
    const v = JSON.stringify(value);
    const prev = this.seen.get(key);
    this.seen.set(key, v);
    if (prev === undefined || prev === v) return;
    if (this.expect.get(key) === v) { this.expect.delete(key); this.lastAt.delete(key); return; }
    this.expect.delete(key);
    const last = this.lastAt.get(key);
    if (last === undefined || now - last > this.gap) {
      const u = this.undos.get(key) ?? [];
      u.push(prev);
      if (u.length > MAX) u.shift();
      this.undos.set(key, u);
    }
    this.lastAt.set(key, now);
    this.redos.delete(key);
  }

  private move(key: string, from: Map<string, string[]>, to: Map<string, string[]>): T | undefined {
    const v = from.get(key)?.pop();
    if (v === undefined) return undefined;
    const cur = this.seen.get(key);
    if (cur !== undefined) to.set(key, [...(to.get(key) ?? []), cur]);
    this.expect.set(key, v);
    this.lastAt.delete(key);
    return JSON.parse(v) as T;
  }

  undo(key: string): T | undefined { return this.move(key, this.undos, this.redos); }
  redo(key: string): T | undefined { return this.move(key, this.redos, this.undos); }
}
