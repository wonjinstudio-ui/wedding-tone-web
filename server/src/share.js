// 신랑·신부 링크(2026-12-08, 배울 점 4: 납품 갤러리).
// 작가가 링크와 숫자 4자리 PIN을 보내면, 신랑·신부는 로그인 없이 사진을 보고(작은 그림·원본), 전체 ZIP을 받고,
// 마음에 드는 사진에 하트를 누르고 메모를 남김 → 작가 다운로드 화면에 '신랑·신부가 고른 사진' 목록으로 보임.
// 셀렉(2026-12-08 개편): 작가가 고를 장수를 정하고(기본 30), 신랑·신부가 '다 골랐어요'를 누르면 하트·메모가 잠김.
// 작가가 '셀렉 다시 열기'를 누르면 다시 고를 수 있음. 장수를 셀 때는 지금 갤러리에 있는 사진만 셈.
// 링크 기간(2026-12-08 결정, config.shareDays 등): 링크를 만든 날부터 30일, 작가가 30일씩 늘려 최대 오늘부터 90일,
// '다 골랐어요' 뒤 14일. 결혼식 보관 기간(14일)이 먼저 끝나면 원본·ZIP은 지우고 링크용 사진·하트·메모만 링크가 닫힐 때까지 남김.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { HttpError, send, readJson, parseCookies, cookie, rateLimiter } from './http.js';
import { requireUser, clientIp, readPrefs, publicStudio } from './auth.js';
import { newId, now, isoAfter } from './db.js';
import { wedding, streamExport, NAME, galleryExport, pickedCount } from './weddings.js';

const COOKIE = 'ws_g';
const TOKEN = /^g[a-z2-7]{20}$/;
const pinLimitIp = rateLimiter(10, 15 * 60_000);     // 한 접속에서 PIN 10번
const pinLimitLink = rateLimiter(60, 60 * 60_000);   // 링크 하나에 1시간 60번(여러 곳에서 돌려 맞히기 방지: 1만 가지 중 60번)

const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

const shareUrl = (ctx, token) => `${ctx.cfg.webOrigin}/g/${token}`;

/** 링크가 닫히는 때. 기간을 정하기 전에 만든 옛 링크는 결혼식 보관 기간 */
export const linkUntil = (w) => w.share_until || w.delete_at;
// 기간(일): config.js 값, 없으면 기본(시험 설정처럼 일부만 넘긴 경우)
const D = (ctx) => ({ days: ctx.cfg.shareDays ?? 30, max: ctx.cfg.shareMaxDays ?? 90, after: ctx.cfg.shareAfterSubmitDays ?? 14 });
const minIso = (a, b) => (a < b ? a : b);
const maxIso = (a, b) => (a > b ? a : b);
/** 전체 받기(ZIP)는 원본·결과를 지우기 전(결혼식 보관 기간)까지만 */
const zipUntil = (w) => (w.work_deleted_at ? null : w.delete_at);

const MAX_LIMIT = 500;
const DEFAULT_LIMIT = 30;

/** 하트·메모 목록 — 지금 갤러리에 있는 사진만 */
function picksOf(ctx, wid, names) {
  const set = new Set(names || []);
  return ctx.db.app.all("SELECT name, picked, note, updated_at FROM share_picks WHERE wedding_id=? AND (picked=1 OR (note IS NOT NULL AND note != '')) ORDER BY name", wid)
    .filter((p) => set.has(p.name)).map((p) => ({ name: p.name, picked: !!p.picked, note: p.note || '', updated_at: p.updated_at }));
}

/** 고를 장수 검사: 1~500 정수, 링크 사진 수 이하, 지금 하트 수 이상 */
function checkLimit(ctx, w, g, limit) {
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) throw new HttpError(400, `고를 장수는 1~${MAX_LIMIT}장 사이로 정해 주세요`);
  const total = g ? g.names.length : 0;
  if (limit > total) throw new HttpError(400, `링크에 있는 사진은 ${total.toLocaleString('ko-KR')}장이에요`);
  const n = pickedCount(ctx, w.id, g?.names);
  if (limit < n) throw new HttpError(409, `이미 ${n.toLocaleString('ko-KR')}장을 골랐어요`);
}
const LOCKED_LIMIT = '셀렉이 끝난 뒤에는 바꿀 수 없어요. 셀렉 다시 열기를 먼저 눌러 주세요';

// ---------- 작가 ----------
function shareGet(ctx, req, res, { id }) {
  const u = requireUser(ctx, req);
  const w = wedding(ctx, u, id);
  const g = galleryExport(ctx, w.id);
  send(res, 200, {
    share: w.share_token ? { url: shareUrl(ctx, w.share_token), pin: w.share_pin, created_at: w.share_created_at } : null,
    ready: !!g && !!w.paid, photos: g ? g.names.length : 0, delete_at: w.delete_at, picks: picksOf(ctx, w.id, g?.names),
    until: w.share_token ? linkUntil(w) : null, zip_until: zipUntil(w),
    can_extend: !!w.share_token && linkUntil(w) < isoAfter(D(ctx).max - 1),
    limit: w.share_limit ?? null, submitted_at: w.share_submitted_at ?? null, picked: pickedCount(ctx, w.id, g?.names),
    // 작가 현황(2026-12-09): 링크를 처음·마지막으로 연 시각, 마지막으로 하트·메모를 바꾼 시각
    opened_at: w.share_token ? w.share_opened_at ?? null : null, seen_at: w.share_token ? w.share_seen_at ?? null : null,
    last_pick_at: lastPickAt(ctx, w.id, g?.names),
  });
}

function lastPickAt(ctx, wid, names) {
  const set = new Set(names || []);
  let last = null;
  for (const p of ctx.db.app.all('SELECT name, updated_at FROM share_picks WHERE wedding_id=? AND updated_at IS NOT NULL', wid)) {
    if (set.has(p.name) && (!last || p.updated_at > last)) last = p.updated_at;
  }
  return last;
}

/** 신랑·신부가 링크를 열었다고 적기(비밀번호를 맞힌 뒤에만). 마지막 시각은 1분에 한 번만 적어 쓰기를 줄임 */
function markSeen(ctx, w) {
  const t = now();
  if (w.share_seen_at && Date.parse(t) - Date.parse(w.share_seen_at) < 60_000) return;
  ctx.db.app.run('UPDATE weddings SET share_opened_at=COALESCE(share_opened_at, ?), share_seen_at=? WHERE id=?', t, t, w.id);
}

// 링크 만들기(이미 있으면 새 주소·새 PIN으로 바꿈 — 예전 링크와 PIN은 막힘. 고르기·메모·고를 장수·보낸 기록은 그대로)
// 본문 {limit?}: 처음 만들 때 없으면 30장. 다시 만들 때 없으면 지금 값 그대로
async function shareCreate(ctx, req, res, { id }) {
  const u = requireUser(ctx, req);
  const w = wedding(ctx, u, id);
  const b = (req.headers['content-type'] || '').startsWith('application/json') ? await readJson(req) : {};
  if (!w.paid) throw new HttpError(402, '다운로드할 수 있게 된 뒤에 링크를 만들 수 있어요');
  const g = galleryExport(ctx, w.id);
  if (!g) throw new HttpError(409, '먼저 다운로드 파일을 만들어 주세요. 다 만들어지면 링크를 만들 수 있어요');
  let limit = w.share_token || w.share_limit != null ? w.share_limit : DEFAULT_LIMIT;
  if (b.limit != null && b.limit !== limit) {
    if (w.share_submitted_at) throw new HttpError(409, LOCKED_LIMIT);
    checkLimit(ctx, w, g, b.limit);
    limit = b.limit;
  }
  // 처음 만들 때 사진이 30장보다 적으면 사진 수까지만
  if (!w.share_token && w.share_limit == null && b.limit == null) limit = Math.min(limit, g.names.length);
  const token = 'g' + (newId('') + newId('')).slice(0, 20);   // 100비트
  const pin = String(crypto.randomInt(0, 10000)).padStart(4, '0');
  const key = crypto.randomBytes(24).toString('base64url');
  // 기간: 처음 만들면 오늘부터 30일. 새 링크로 바꿀 때는 이미 정해진 기간을 그대로(줄이지 않음)
  const until = w.share_token && w.share_until ? w.share_until : isoAfter(D(ctx).days);
  // 새 주소는 아직 아무도 열지 않았음 → 연 시각을 비움(고른 것은 그대로)
  ctx.db.app.run('UPDATE weddings SET share_token=?, share_pin=?, share_key=?, share_created_at=?, share_limit=?, share_until=?, share_opened_at=NULL, share_seen_at=NULL WHERE id=?', token, pin, key, now(), limit, until, w.id);
  send(res, 201, { share: { url: shareUrl(ctx, token), pin, created_at: now() }, limit, until });
}

// 고를 장수 바꾸기(셀렉이 끝나기 전에만)
async function shareLimit(ctx, req, res, { id }) {
  const u = requireUser(ctx, req);
  const w = wedding(ctx, u, id);
  const b = await readJson(req);
  if (!w.share_token) throw new HttpError(404, '먼저 링크를 만들어 주세요');
  if (w.share_submitted_at) throw new HttpError(409, LOCKED_LIMIT);
  checkLimit(ctx, w, galleryExport(ctx, w.id), b.limit);
  ctx.db.app.run('UPDATE weddings SET share_limit=? WHERE id=?', b.limit, w.id);
  send(res, 200, { limit: b.limit });
}

// 링크 기간 늘리기: 30일 더(최대 오늘부터 90일)
function shareExtend(ctx, req, res, { id }) {
  const u = requireUser(ctx, req);
  const w = wedding(ctx, u, id);
  if (!w.share_token) throw new HttpError(404, '먼저 링크를 만들어 주세요');
  const cap = isoAfter(D(ctx).max);
  const from = maxIso(linkUntil(w), now());
  const until = minIso(new Date(Date.parse(from) + D(ctx).days * 86400e3).toISOString().replace(/\.\d+Z$/, '+00:00'), cap);
  ctx.db.app.run('UPDATE weddings SET share_until=? WHERE id=?', until, w.id);
  send(res, 200, { until, can_extend: until < isoAfter(D(ctx).max - 1) });
}

// 셀렉 다시 열기: 신랑·신부가 다시 하트·메모를 바꿀 수 있게. 고를 시간이 남도록 링크는 오늘부터 최소 14일
function shareReopen(ctx, req, res, { id }) {
  const u = requireUser(ctx, req);
  const w = wedding(ctx, u, id);
  const until = w.share_token ? maxIso(linkUntil(w), isoAfter(D(ctx).after)) : w.share_until;
  ctx.db.app.run('UPDATE weddings SET share_submitted_at=NULL, share_until=? WHERE id=?', until ?? null, w.id);
  send(res, 200, { ok: true, until: until ?? null });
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
  if (!w || linkUntil(w) < now()) throw new HttpError(404, '링크가 바뀌었거나 볼 수 있는 기간이 지났어요. 작가님께 문의해 주세요');
  return w;
}

function unlocked(ctx, req, token) {
  const w = byToken(ctx, token);
  if (!same(parseCookies(req)[COOKIE], w.share_key)) throw new HttpError(401, '비밀번호 4자리를 입력해 주세요', { need: 'pin' });
  return w;
}

async function unlock(ctx, req, res, { token }) {
  const w = byToken(ctx, token);
  pinLimitIp(`g:${token}:${clientIp(ctx, req)}`);
  pinLimitLink(`g:${token}`);
  const b = await readJson(req);
  if (!same(String(b.pin ?? '').trim(), w.share_pin)) throw new HttpError(401, '비밀번호가 맞지 않아요');
  const maxAge = Math.max(60, Math.floor((Date.parse(linkUntil(w)) - Date.now()) / 1000));
  res.setHeader('Set-Cookie', cookie(COOKIE, w.share_key, { maxAge, secure: ctx.cfg.prod, path: `/api/g/${token}` }));
  markSeen(ctx, w);
  send(res, 200, { ok: true });
}

function gallery(ctx, req, res, { token }) {
  const w = unlocked(ctx, req, token);
  const g = galleryExport(ctx, w.id);
  if (!g) throw new HttpError(404, '사진을 준비하고 있어요. 잠시 뒤에 다시 열어 주세요');
  const picks = new Map(ctx.db.app.all('SELECT name, picked, note FROM share_picks WHERE wedding_id=?', w.id).map((p) => [p.name, p]));
  const owner = ctx.db.app.get('SELECT name FROM users WHERE id=?', w.user_id);
  markSeen(ctx, w);
  send(res, 200, {
    title: w.title, photographer: owner?.name || null, studio: publicStudio(readPrefs(ctx, w.user_id)), delete_at: linkUntil(w), until: linkUntil(w), zip_until: zipUntil(w),
    limit: w.share_limit ?? null, picked: pickedCount(ctx, w.id, g.names), submitted_at: w.share_submitted_at ?? null,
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
  if (w.share_submitted_at) throw new HttpError(409, '작가님께 이미 보냈어요. 바꾸려면 작가님께 말씀해 주세요');
  const cur = ctx.db.app.get('SELECT picked, note FROM share_picks WHERE wedding_id=? AND name=?', w.id, name) || { picked: 0, note: '' };
  const picked = 'picked' in b ? (b.picked ? 1 : 0) : cur.picked;
  if (picked && !cur.picked && w.share_limit != null && pickedCount(ctx, w.id, g.names) >= w.share_limit) {
    throw new HttpError(409, `${w.share_limit.toLocaleString('ko-KR')}장까지 고를 수 있어요. 다른 사진의 하트를 빼고 골라 주세요`);
  }
  const note = 'note' in b ? String(b.note ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, 500) : (cur.note || '');
  ctx.db.app.run(`INSERT INTO share_picks (wedding_id, name, picked, note, updated_at) VALUES (?,?,?,?,?)
                  ON CONFLICT(wedding_id, name) DO UPDATE SET picked=excluded.picked, note=excluded.note, updated_at=excluded.updated_at`,
    w.id, name, picked, note, now());
  send(res, 200, { name, picked: !!picked, note });
}

// 다 골랐어요: 작가에게 보냄 → 하트·메모 잠김
function submit(ctx, req, res, { token }) {
  const w = unlocked(ctx, req, token);
  if (w.share_submitted_at) return send(res, 200, { submitted_at: w.share_submitted_at });
  if (!pickedCount(ctx, w.id, galleryExport(ctx, w.id)?.names)) throw new HttpError(400, '먼저 마음에 드는 사진에 하트를 눌러 주세요');
  const at = now();
  // 다 고르면 그날부터 14일 뒤 닫힘(이미 그보다 일찍 닫히면 그대로) — 작가가 목록을 옮길 시간
  ctx.db.app.run('UPDATE weddings SET share_submitted_at=?, share_until=? WHERE id=?', at, minIso(linkUntil(w), isoAfter(D(ctx).after)), w.id);
  send(res, 200, { submitted_at: at });
}

function zip(ctx, req, res, { token }) {
  const w = unlocked(ctx, req, token);
  const g = galleryExport(ctx, w.id);
  if (!g) throw new HttpError(404, '사진을 준비하고 있어요');
  if (!zipUntil(w)) throw new HttpError(410, '전체 받기 기간이 지났어요. 사진을 열어 한 장씩 받을 수 있어요');
  streamExport(ctx, res, w, g.job);
}

export function shareRoutes(router) {
  const W = '/api/weddings/:id/share';
  router.add('GET', W, shareGet)
    .add('POST', W, shareCreate)
    .add('PATCH', W, shareLimit)
    .add('POST', `${W}/reopen`, shareReopen)
    .add('POST', `${W}/extend`, shareExtend)
    .add('DELETE', W, shareDelete)
    .add('POST', '/api/g/:token/unlock', unlock)
    .add('GET', '/api/g/:token', gallery)
    .add('GET', '/api/g/:token/photo/:name', photo)
    .add('PUT', '/api/g/:token/picks/:name', pick)
    .add('POST', '/api/g/:token/submit', submit)
    .add('GET', '/api/g/:token/zip', zip);
}
