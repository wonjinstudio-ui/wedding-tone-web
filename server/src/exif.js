// 촬영 정보(EXIF) 읽기 — 의존성 없이 JPG 앞부분의 APP1(Exif) → TIFF IFD0 → ExifIFD에서 네 값만(2026-12-08, 작업 화면 오른쪽 위 히스토그램 아래 한 줄)
// 0x8827 ISO · 0x920A 초점거리 · 0x829D 조리개 · 0x829A 노출시간. 깨졌거나 없으면 null
const TAGS = { 0x8827: 'iso', 0x920a: 'focal', 0x829d: 'fnumber', 0x829a: 'shutter' };

export function readExif(buf) {
  try {
    if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
    let p = 2;
    while (p + 4 <= buf.length && buf[p] === 0xff) {
      const marker = buf[p + 1];
      const len = buf.readUInt16BE(p + 2);
      if (marker === 0xda || marker === 0xd9) return null;           // 그림 데이터 시작: EXIF 없음
      if (marker === 0xe1 && buf.toString('binary', p + 4, p + 10) === 'Exif\0\0') return tiff(buf.subarray(p + 10, p + 2 + len));
      p += 2 + len;
    }
    return null;
  } catch { return null; }
}

function tiff(t) {
  const le = t.toString('binary', 0, 2) === 'II';
  if (!le && t.toString('binary', 0, 2) !== 'MM') return null;
  const u16 = (o) => (le ? t.readUInt16LE(o) : t.readUInt16BE(o));
  const u32 = (o) => (le ? t.readUInt32LE(o) : t.readUInt32BE(o));
  const entries = (ifd) => Array.from({ length: u16(ifd) }, (_, i) => ifd + 2 + i * 12);
  const exifPtr = entries(u32(4)).find((e) => u16(e) === 0x8769);
  if (exifPtr === undefined) return null;
  const out = {};
  for (const e of entries(u32(exifPtr + 8))) {
    const key = TAGS[u16(e)];
    if (!key) continue;
    const type = u16(e + 2);
    if (type === 3) out[key] = u16(e + 8);
    else if (type === 4) out[key] = u32(e + 8);
    else if (type === 5) {
      const at = u32(e + 8), n = u32(at), d = u32(at + 4);
      if (!d) continue;
      out[key] = key === 'shutter' ? shutter(n, d) : Math.round((n / d) * 10) / 10;
    }
  }
  return out;
}

function shutter(n, d) {
  const s = n / d;
  if (s >= 1) return `${Math.round(s * 10) / 10}s`;
  return `1/${Math.round(d / n)}`;
}
