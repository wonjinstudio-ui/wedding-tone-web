// 신랑·신부 링크(2026-12-08, 배울 점 4: 납품 갤러리).
// 작가가 링크와 숫자 4자리 PIN을 보내면, 신랑·신부는 로그인 없이 사진을 보고(작은 그림·원본), 전체 ZIP을 받고,
// 마음에 드는 사진에 하트를 누르고 메모를 남김 → 작가 다운로드 화면에 '정밀 보정 요청' 목록으로 보임.
// 사진·고르기·메모는 결혼식 보관 기간(14일)이 지나면 결혼식과 함께 지워짐.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { HttpError, send, readJson, parseCookies, cookie, rateLimiter } from './http.js';
import { requireUser, clientIp } from './auth.js';
import { newId, now } from './db.js';
import { wedding, streamExport, NAME } from './weddings.js';

const COOKIE = 'ws_g';
const TOKEN = /^g[a-z2-7]{20}$/;
const pinLimitIp = rateLimiter(10, 15 * 60_000);     // 한 접속에서 PIN 10번
const pinLimitLink = rateLimiter(60, 60 * 60_000);   // 링크 하나에 1시간 60번(여러 곳에서 돌려 맞히기 방지: 1만 가지 중 60번)

const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** 갤러리 파일(작은 그림·원본)이 있는 마지막 내보내기. 워커가 결과에 {gallery: {prefix, names}}를 남김 */
function galleryExport(ctx, wid) {
  const rows = ctx.db.jobs.all("SELECT * FROM jobs WHERE wedding_id=? AND kind='export' AND state='done' ORDER BY created_at DESC LIMIT 10", wid);
  for (const j of rows) {
    const r = JSON.parse(j.result || '{}');
    if (r.gallery && Array.isArray(r.gallery.names) && r.gallery.names.length) return { job: j, prefix: r.gallery.prefix, names: r.gallery.names };
  }
  return null;
}

const shareUrl = (ctx, token) => `${ctx.cfg.webOrigin}/g/${token}`;

function picksOf(ctx, wid) {
  return ctx.db.app.all("SELECT name, picked, note, updated_at FROM share_picks WHERE wedding_id=? AND (picked=1 OR (note IS NOT NULL AND note != '')) ORDER BY name", wid)
    .map((p) => ({ name: p.name, picked: !!p.picked, note: p.note || '', updated_at: p.updated_at }));
}

// ---------- 작가 ----------
function shareGet(ctx, req, res, { id }) {
  const u = requireUser(ctx, req);
  const w = wedding(ctx, u, id);
  const g = galleryExport(ctx, w.id);
  send(res, 200, {
    share: w.share_token ? { url: shareUrl(ctx, w.share_token), pin: w.share_pin, created_at: w.share_created_at } : null,
    ready: !!g && !!w.paid, photos: g ? g.names.length : 0, delete_at: w.delete_at, picks: picksOf(ctx, w.id),
  });
}

// 링크 만들기(이미 있으면 새 주소·새 PIN으로 바꿈 — 예전 링크와 PIN은 막힘. 고르기·메모는 그대로)
function shareCreate(ctx, req, res, { id }) {
  const u = requireUser(ctx, req);
  const w = wedding(ctx, u, id);
  if (!w.paid) throw new HttpError(402, '다운로드할 수 있게 된 뒤에 링크를 만들 수 있어요');
  if (!galleryExport(ctx, w.id)) throw new HttpError(409, '먼저 보정한 사진을 내보내 주세요. 내보내기가 끝나면 링크를 만들 수 있어요');
  const token = 'g' + (newId('') + newId('')).slice(0, 20);   // 100비트
  const pin = String(crypto.randomInt(0, 10000)).padStart(4, '0');
  const key = crypto.randomBytes(24).toString('base64url');
  ctx.db.app.run('UPDATE weddings SET share_token=?, share_pin=?, share_key=?, share_created_at=? WHERE id=?', token, pin, key, now(), w.id);
  send(res, 201, { share: { url: shareUrl(ctx, token), pin, created_at: now() } });
}

function shareDelete(ctx, req, res, { id }) {
  const u = requireUser(ctx, req);
  const w = wedding(ctx, u, id);
  ctx.db.app.run('UPDATE weddings SET share_token=NULL, share_pin=NULL, share_key=NULL WHERE id=?', w.id);
  send(res, 200, { ok: true });
}

// ---------- 신랑·신부(로그인 없음) ----------
function byToken(ctx, token) {
  if (!TOKEN.test(token)) throw new HttpError(404, '링크를 찾을 수 없어요');
  const w = ctx.db.app.get('SELECT * FROM weddings WHERE share_token=? AND deleted_at IS NULL', token);
  if (!w) throw new HttpError(404, '링크가 바뀌었거나 보관 기간이 지나 사진이 지워졌어요. 작가님께 문의해 주세요');
  return w;
}

function unlocked(ctx, req, token) {
  const w = byToken(ctx, token);
  if (!same(parseCookies(req)[COOKIE], w.share_key)) throw new HttpError(401, 'PIN을 입력해 주세요', { need: 'pin' });
  return w;
}

async function unlock(ctx, req, res, { token }) {
  const w = byToken(ctx, token);
  pinLimitIp(`g:${token}:${clientIp(ctx, req)}`);
  pinLimitLink(`g:${token}`);
  const b = await readJson(req);
  if (!same(String(b.pin ?? '').trim(), w.share_pin)) throw new HttpError(401, 'PIN이 맞지 않아요');
  const maxAge = Math.max(60, Math.floor((Date.parse(w.delete_at) - Date.now()) / 1000));
  res.setHeader('Set-Cookie', cookie(COOKIE, w.share_key, { maxAge, secure: ctx.cfg.prod, path: `/api/g/${token}` }));
  send(res, 200, { ok: true });
}

function gallery(ctx, req, res, { token }) {
  const w = unlocked(ctx, req, token);
  const g = galleryExport(ctx, w.id);
  if (!g) throw new HttpError(404, '사진을 준비하고 있어요. 잠시 뒤에 다시 열어 주세요');
  const picks = new Map(ctx.db.app.all('SELECT name, picked, note FROM share_picks WHERE wedding_id=?', w.id).map((p) => [p.name, p]));
  const owner = ctx.db.app.get('SELECT name FROM users WHERE id=?', w.user_id);
  send(res, 200, {
    title: w.title, photographer: owner?.name || null, delete_at: w.delete_at,
    photos: g.names.map((n) => ({ name: n, picked: !!picks.get(n)?.picked, note: picks.get(n)?.note || '' })),
  });
}

function photo(ctx, req, res, { token, name }) {
  const w = unlocked(ctx, req, token);
  const g = galleryExport(ctx, w.id);
  if (!g || !g.names.includes(name)) throw new HttpError(404, '사진을 찾을 수 없어요');
  const size = new URL(req.url, 'http://x').searchParams.get('size') === 'full' ? 'full' : 'thumbs';
  const key = `${g.prefix}${size}/${name}`;
  const dl = new URL(req.url, 'http://x').searchParams.get('download') === '1';
  if (ctx.storage.kind !== 'local') {
    res.writeHead(302, { Location: ctx.storage.downloadUrl(key), 'Cache-Control': 'no-store' });
    return res.end();
  }
  const file = ctx.storage.path(key);
  if (!fs.existsSync(file)) throw new HttpError(404, '사진 파일이 지워졌어요');
  res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': fs.statSync(file).size, 'Cache-Control': 'private, max-age=3600',
    ...(dl ? { 'Content-Disposition': `attachment; filename="photo.jpg"; filename*=UTF-8''${encodeURIComponent(name)}` } : {}) });
  fs.createReadStream(file).pipe(res);
}

async function pick(ctx, req, res, { token, name }) {
  const w = unlocked(ctx, req, token);
  const g = galleryExport(ctx, w.id);
  if (!g || !NAME.test(name) || !g.names.includes(name)) throw new HttpError(404, '사진을 찾을 수 없어요');
  const b = await readJson(req, 16 * 1024);
  const cur = ctx.db.app.get('SELECT picked, note FROM share_picks WHERE wedding_id=? AND name=?', w.id, name) || { picked: 0, note: '' };
  const picked = 'picked' in b ? (b.picked ? 1 : 0) : cur.picked;
  const note = 'note' in b ? String(b.note ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, 500) : (cur.note || '');
  ctx.db.app.run(`INSERT INTO share_picks (wedding_id, name, picked, note, updated_at) VALUES (?,?,?,?,?)
                  ON CONFLICT(wedding_id, name) DO UPDATE SET picked=excluded.picked, note=excluded.note, updated_at=excluded.updated_at`,
    w.id, name, picked, note, now());
  send(res, 200, { name, picked: !!picked, note });
}

function zip(ctx, req, res, { token }) {
  const w = unlocked(ctx, req, token);
  const g = galleryExport(ctx, w.id);
  if (!g) throw new HttpError(404, '사진을 준비하고 있어요');
  streamExport(ctx, res, w, g.job);
}

export function shareRoutes(router) {
  const W = '/api/weddings/:id/share';
  router.add('GET', W, shareGet)
    .add('POST', W, shareCreate)
    .add('DELETE', W, shareDelete)
    .add('POST', '/api/g/:token/unlock', unlock)
    .add('GET', '/api/g/:token', gallery)
    .add('GET', '/api/g/:token/photo/:name', photo)
    .add('PUT', '/api/g/:token/picks/:name', pick)
    .add('GET', '/api/g/:token/zip', zip);
}
