// 가입 전 체험: 올리기 전에 고른 사진의 촬영 정보(EXIF)만 읽어, 맞출 짝이 없을 것 같으면 먼저 알려 줌(2026-12-08 대표님 요청).
// 엔진은 5분 넘게 비면 다른 장면으로 나누고(02_prototype wsnap/tone.py TONE_SCENE_GAP_S), 색온도는 카메라 기록이나
// 기종 색 행렬로 구함(wsnap/cammatrix.py _MAKERS). 여기서는 시간과 카메라 회사만 보므로 '그럴 수 있어요' 수준의 안내.
// import 없는 순수 함수 — web/test/trial-check.test.ts가 확인

/** 엔진이 장면을 나누는 시간 간격(5분) */
export const SCENE_GAP_MS = 5 * 60_000;

/** 엔진이 색온도를 구할 수 있는 카메라 회사(wsnap/cammatrix.py _MAKERS와 같게) */
const MAKERS = ["canon", "nikon", "sony", "fujifilm", "panasonic", "olympus", "om digital", "leica"];

export type PhotoMeta = { make: string | null; time: number | null };
export type TrialCheck = {
  total: number;
  noExif: number;        // 촬영 시각도 카메라 정보도 없음(보정 프로그램에서 내보냈거나 메신저로 받은 사진)
  unsupported: number;   // 카메라 정보는 있지만 엔진이 아직 색온도를 못 구하는 기기(휴대폰 등)
  paired: number;        // 5분 안에 찍은 다른 사진이 있는 사진(같은 장면이 될 수 있음)
};

export function isSupportedMake(make: string | null): boolean {
  const m = (make ?? "").toLowerCase();
  return MAKERS.some((k) => m.includes(k));
}

export function checkTrial(list: PhotoMeta[]): TrialCheck {
  const noExif = list.filter((p) => !p.make && p.time == null).length;
  const unsupported = list.filter((p) => p.make && !isSupportedMake(p.make)).length;
  const times = list.filter((p) => isSupportedMake(p.make) && p.time != null).map((p) => p.time as number).sort((a, b) => a - b);
  const paired = times.filter((t, i) => (i > 0 && t - times[i - 1] <= SCENE_GAP_MS) || (i < times.length - 1 && times[i + 1] - t <= SCENE_GAP_MS)).length;
  return { total: list.length, noExif, unsupported, paired };
}

/** 그대로 올려도 비교가 거의 안 보일 것 같으면 true(맞출 짝이 2장 미만이거나, 분석 못 하는 사진이 섞임) */
export function needsWarning(c: TrialCheck): boolean {
  return c.paired < 2 || c.noExif > 0 || c.unsupported > 0;
}

/** JPG 앞부분에서 카메라 회사(Make)와 촬영 시각(DateTimeOriginal, 없으면 DateTime)을 읽음. 시각은 비교용 숫자(ms, 시간대 무시) */
export function readPhotoMeta(buf: Uint8Array): PhotoMeta {
  const none: PhotoMeta = { make: null, time: null };
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return none;
  let i = 2;
  while (i + 4 <= buf.length && buf[i] === 0xff) {
    const m = buf[i + 1];
    if (m === 0xda || m === 0xd9) return none;                      // 그림 데이터 시작 → EXIF 없음
    const len = (buf[i + 2] << 8) | buf[i + 3];
    if (m === 0xe1 && buf[i + 4] === 0x45 && buf[i + 5] === 0x78 && buf[i + 6] === 0x69 && buf[i + 7] === 0x66) {
      return readTiff(buf.subarray(i + 10, Math.min(buf.length, i + 2 + len)));
    }
    i += 2 + len;
  }
  return none;
}

function readTiff(t: Uint8Array): PhotoMeta {
  const none: PhotoMeta = { make: null, time: null };
  if (t.length < 8) return none;
  const le = t[0] === 0x49 && t[1] === 0x49;
  if (!le && !(t[0] === 0x4d && t[1] === 0x4d)) return none;
  const u16 = (o: number) => (o + 2 > t.length ? 0 : le ? t[o] | (t[o + 1] << 8) : (t[o] << 8) | t[o + 1]);
  const u32 = (o: number) => (o + 4 > t.length ? 0 : le
    ? (t[o] | (t[o + 1] << 8) | (t[o + 2] << 16)) + t[o + 3] * 0x1000000
    : t[o] * 0x1000000 + ((t[o + 1] << 16) | (t[o + 2] << 8) | t[o + 3]));
  const ascii = (e: number) => {
    const n = u32(e + 4);
    const at = n <= 4 ? e + 8 : u32(e + 8);
    if (!n || at + n > t.length) return null;
    let s = "";
    for (let k = 0; k < n && t[at + k]; k++) s += String.fromCharCode(t[at + k]);
    return s.trim() || null;
  };
  const tags = (ifd: number) => {
    const out = new Map<number, number>();                           // 태그 → 항목 위치
    const n = u16(ifd);
    for (let k = 0; k < n && k < 512; k++) out.set(u16(ifd + 2 + k * 12), ifd + 2 + k * 12);
    return out;
  };
  const ifd0 = tags(u32(4));
  const make = ifd0.has(0x010f) ? ascii(ifd0.get(0x010f)!) : null;
  let when = ifd0.has(0x0132) ? ascii(ifd0.get(0x0132)!) : null;    // DateTime(고친 시각일 수 있어 마지막 수단)
  if (ifd0.has(0x8769)) {
    const exif = tags(u32(ifd0.get(0x8769)! + 8));
    if (exif.has(0x9003)) when = ascii(exif.get(0x9003)!) ?? when;  // DateTimeOriginal
  }
  return { make, time: parseExifTime(when) };
}

/** "2026:11:21 12:31:05" → ms(UTC로 읽음, 사진끼리 비교에만 씀) */
export function parseExifTime(s: string | null): number | null {
  const m = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(s ?? "");
  if (!m || m[1] === "0000") return null;
  const v = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  return Number.isFinite(v) ? v : null;
}
