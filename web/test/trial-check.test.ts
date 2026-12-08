// 가입 전 체험의 '올리기 전 확인'(2026-12-08): 촬영 정보 읽기와 맞출 짝 판단
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkTrial, isCoarseMake, needsWarning, parseExifTime, readPhotoMeta, SCENE_GAP_MS } from "../src/lib/trial-check.ts";

/** Make와 DateTimeOriginal만 든 작은 JPG 머리(EXIF APP1) */
function jpg(make: string | null, when: string | null, le = true): Uint8Array {
  const b: number[] = [];
  const w16 = (v: number) => (le ? b.push(v & 255, v >> 8) : b.push(v >> 8, v & 255));
  const w32 = (v: number) => (le ? b.push(v & 255, (v >> 8) & 255, (v >> 16) & 255, v >>> 24) : b.push(v >>> 24, (v >> 16) & 255, (v >> 8) & 255, v & 255));
  const str = (s: string) => [...s].map((c) => c.charCodeAt(0)).concat(0);
  const mk = make ? str(make) : [];
  const dt = when ? str(when) : [];
  // TIFF: 머리 8 + IFD0(항목 2개: Make, ExifIFD) + ExifIFD(항목 1개) + 글자들
  const ifd0 = 8, n0 = 2, exifIfd = ifd0 + 2 + n0 * 12 + 4, n1 = 1, data = exifIfd + 2 + n1 * 12 + 4;
  b.push(...(le ? [0x49, 0x49] : [0x4d, 0x4d])); w16(42); w32(ifd0);
  w16(n0);
  w16(0x010f); w16(2); w32(mk.length); w32(mk.length > 4 ? data : 0);
  w16(0x8769); w16(4); w32(1); w32(exifIfd);
  w32(0);
  w16(n1);
  w16(0x9003); w16(2); w32(dt.length); w32(data + mk.length);
  w32(0);
  b.push(...mk, ...dt);
  const app1 = [0x45, 0x78, 0x69, 0x66, 0, 0, ...b];
  const len = app1.length + 2;
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, len >> 8, len & 255, ...app1, 0xff, 0xda]);
}

test("촬영 정보 읽기: 카메라 회사와 촬영 시각(바이트 순서 두 가지)", () => {
  for (const le of [true, false]) {
    const m = readPhotoMeta(jpg("Canon", "2026:11:21 12:31:05", le));
    assert.equal(m.make, "Canon");
    assert.equal(m.time, Date.UTC(2026, 10, 21, 12, 31, 5));
  }
  assert.deepEqual(readPhotoMeta(new Uint8Array([0xff, 0xd8, 0xff, 0xda])), { make: null, time: null });
  assert.deepEqual(readPhotoMeta(new Uint8Array([1, 2, 3])), { make: null, time: null });
  assert.equal(parseExifTime("0000:00:00 00:00:00"), null);
});

const at = (min: number) => Date.UTC(2026, 10, 21, 11, 0) + min * 60_000;

test("모두 다른 때 찍은 사진 10장 → 맞출 짝 없음, 알려 줌", () => {
  const c = checkTrial(Array.from({ length: 10 }, (_, i) => ({ make: "Canon", time: at(i * 20) })));
  assert.equal(c.paired, 0);
  assert.equal(c.coarse, 0);
  assert.ok(needsWarning(c));
});

test("한 장소에서 연달아 찍은 사진이 섞이면 알리지 않음", () => {
  const c = checkTrial([0, 1, 2, 3, 4, 90, 91, 92, 93, 94].map((m) => ({ make: "NIKON CORPORATION", time: at(m) })));
  assert.equal(c.paired, 10);
  assert.equal(c.coarse, 0);
  assert.ok(!needsWarning(c));
  assert.equal(checkTrial([{ make: "SONY", time: at(0) }, { make: "SONY", time: at(0) + SCENE_GAP_MS + 1 }]).paired, 0);
});

test("촬영 정보가 없는 사진·휴대폰 사진은 알려 줌", () => {
  const c = checkTrial([{ make: null, time: null }, { make: "Apple", time: at(0) }, { make: "Canon", time: at(1) }, { make: "Canon", time: at(2) }]);
  assert.equal(c.noExif, 1);
  assert.equal(c.unsupported, 1);
  assert.equal(c.paired, 2);   // 휴대폰 사진은 짝으로 세지 않음
  assert.ok(needsWarning(c));
});

test("소니·후지필름은 분석되지만 덜 세밀함을 알려 줌", () => {
  const c = checkTrial([0, 1, 2, 3].map((m, i) => ({ make: i % 2 ? "FUJIFILM" : "SONY", time: at(m) })));
  assert.equal(c.coarse, 4);
  assert.equal(c.unsupported, 0);
  assert.equal(c.paired, 4);
  assert.ok(needsWarning(c));
  assert.ok(isCoarseMake("SONY") && isCoarseMake("FUJIFILM") && !isCoarseMake("Canon") && !isCoarseMake(null));
});

test("캐논과 소니를 섞으면 소니만 세고 짝은 함께 셈", () => {
  const c = checkTrial([{ make: "Canon", time: at(0) }, { make: "Canon", time: at(1) }, { make: "SONY", time: at(2) }]);
  assert.equal(c.coarse, 1);
  assert.equal(c.paired, 3);
});
