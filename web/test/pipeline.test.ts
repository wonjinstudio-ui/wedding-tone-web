// 업로드 겹치기(2026-12-09): 줄이기와 올리기를 따로 돌려 한 장을 올리는 동안 다음 장을 줄여 둠
import { test } from "node:test";
import assert from "node:assert/strict";
import { pipeline } from "../src/lib/pipeline.ts";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("모든 사진을 한 번씩만 올림, 못 줄인 사진(null)은 건너뜀", async () => {
  const sent: number[] = [];
  await pipeline(30, {
    makers: 3, senders: 4, buffer: 4, signal: new AbortController().signal,
    make: async (i) => { await sleep(i % 3); return i % 10 === 7 ? null : i; },
    send: async (x) => { await sleep(1); sent.push(x); },
  });
  assert.deepEqual([...sent].sort((a, b) => a - b), Array.from({ length: 30 }, (_, i) => i).filter((i) => i % 10 !== 7));
});

test("동시 올리기·줄이기 수와 기다리는 줄 길이를 넘지 않음(메모리)", async () => {
  let up = 0, maxUp = 0, waiting = 0, maxWaiting = 0;
  const busy = new Set<number>(); let slotClash = false;
  await pipeline(40, {
    makers: 2, senders: 3, buffer: 2, signal: new AbortController().signal,
    make: async (i, slot) => {
      if (busy.has(slot)) slotClash = true;   // 줄이기 일꾼 하나는 한 번에 한 장만
      busy.add(slot); await sleep(1); busy.delete(slot);
      waiting++; maxWaiting = Math.max(maxWaiting, waiting);
      return i;
    },
    send: async () => { waiting--; up++; maxUp = Math.max(maxUp, up); await sleep(4); up--; },
  });
  assert.equal(slotClash, false);
  assert.ok(maxUp <= 3, `동시 올리기 ${maxUp}`);
  assert.ok(maxWaiting <= 2 + 2, `줄인 채 기다린 장수 ${maxWaiting}`);   // 줄에 2장 + 줄이기 일꾼이 막 끝낸 2장
});

test("줄이기와 올리기가 겹침: 1줄 1올림이어도 차례로 할 때보다 빠름", async () => {
  const n = 12, t = 15;
  const t0 = Date.now();
  await pipeline(n, { makers: 1, senders: 1, buffer: 1, signal: new AbortController().signal, make: async (i) => { await sleep(t); return i; }, send: () => sleep(t) });
  const took = Date.now() - t0;
  assert.ok(took < n * t * 2 * 0.75, `${took}ms (차례로면 ${n * t * 2}ms)`);
});

test("멈추면 더 줄이거나 올리지 않고 끝남(멈춘 채 기다리지 않음)", async () => {
  const ac = new AbortController();
  let made = 0;
  const run = pipeline(1000, {
    makers: 2, senders: 2, buffer: 1, signal: ac.signal,
    make: async (i) => { made++; await sleep(1); return i; },
    send: () => sleep(50),
  });
  await sleep(20);
  ac.abort();
  await run;   // 끝나지 않으면 테스트가 시간 초과로 실패
  assert.ok(made < 20, `멈춘 뒤에도 ${made}장 줄임`);
});
