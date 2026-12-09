// 줄이기와 올리기 겹치기(2026-12-09 대표님 요청 '업로드 속도'): 예전엔 한 줄이 '줄이기 → 올리기'를 차례로 해서
// 줄이는 동안 인터넷이, 올리는 동안 계산이 놀았음. 이제 줄이기 일꾼(makers)은 다음 장을 줄여 기다리는 줄에 넣고,
// 올리기(senders)는 줄에서 꺼내 올림. 기다리는 줄은 buffer장까지만(줄인 사진을 메모리에 쌓아 두지 않게).
// 바깥 가져오기가 없는 순수 함수라 node 테스트(test/pipeline.test.ts)로 확인함.

export type PipelineOpts<T> = {
  makers: number;      // 줄이기 일꾼 수(Web Worker 수). make의 slot = 일꾼 번호, 한 일꾼은 한 번에 한 장
  senders: number;     // 동시에 올리는 수
  buffer: number;      // 줄였지만 아직 안 올린 사진을 몇 장까지 들고 있을지
  signal: AbortSignal; // 멈추기
  make: (i: number, slot: number) => Promise<T | null>;   // null = 못 줄임(올리지 않음, 실패 기록은 make 쪽에서)
  send: (x: T) => Promise<void>;                           // 다시 시도·실패 기록은 send 쪽에서(여기서는 던지지 않는 것을 기대)
};

export async function pipeline<T>(n: number, o: PipelineOpts<T>): Promise<void> {
  const q: T[] = [];
  let next = 0, makersLeft = o.makers;
  const wakeSenders: (() => void)[] = [], wakeMakers: (() => void)[] = [];
  const ping = (a: (() => void)[]) => { for (const f of a.splice(0)) f(); };
  const wait = (a: (() => void)[]) => new Promise<void>((r) => a.push(r));
  const onAbort = () => { ping(wakeSenders); ping(wakeMakers); };   // 기다리던 쪽이 멈춤을 보고 끝나게
  o.signal.addEventListener("abort", onAbort);

  const maker = async (slot: number) => {
    try {
      while (!o.signal.aborted) {
        const i = next++;
        if (i >= n) return;
        const x = await o.make(i, slot);
        if (x === null) continue;
        while (q.length >= o.buffer && !o.signal.aborted) await wait(wakeMakers);
        if (o.signal.aborted) return;
        q.push(x);
        ping(wakeSenders);
      }
    } finally {
      makersLeft--;
      ping(wakeSenders);
    }
  };
  const sender = async () => {
    while (!o.signal.aborted) {
      if (q.length) {
        const x = q.shift() as T;
        ping(wakeMakers);
        await o.send(x);
      } else if (makersLeft === 0) return;
      else await wait(wakeSenders);
    }
  };
  try {
    await Promise.all([...Array.from({ length: o.makers }, (_, k) => maker(k)), ...Array.from({ length: o.senders }, () => sender())]);
  } finally {
    o.signal.removeEventListener("abort", onAbort);
  }
}
