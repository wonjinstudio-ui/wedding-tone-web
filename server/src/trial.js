// 가입 전 체험(2026-12-08, 배울 점 1): 로그인 없이 JPG 10장까지 올리면, 엔진이 조명 구역을 나누고 구역마다 기준 컷을
// 자동으로 정해(보정값은 손대지 않음) 같은 구역 사진의 밝기·색을 기준 컷에 맞춘 결과를 '보정 전 / 톤 맞춤' 비교로 보여 줌.
// 다운로드는 없음. 사진은 1시간 뒤(또는 '지금 지우기') 워커 delete 작업으로 지움.
// 브라우저 구분은 체험 쿠키(ws_trial, 경로 /api/trial) 하나뿐 — DB에는 sha256만.
import crypto from 'node:crypto';
import { HttpError, send, readJson, parseCookies, cookie, rateLimiter } from './http.js';
import { clientIp } from './auth.js';
import { newId, now, isoAfterMs, submitJob, jobView, activeJob, lastJob } from './db.js';
import { engine, saveJpg, NAME } from './weddings.js';

const COOKIE = 'ws_trial';
const PATH = '/api/trial';
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const startLimit = rateLimiter(5, 60 * 60_000);      // 한 접속에서 1시간에 5번

function current(ctx, req) {
  const key = parseCookies(req)[COOKIE];
  if (!key) throw new HttpError(404, '체험을 찾을 수 없어요. 처음부터 다시 시작해 주세요', { need: 'start' });
  const t = ctx.db.app.get('SELECT * FROM trials WHERE key_hash=? AND deleted_at IS NULL AND delete_at > ?', sha256(key), now());
  if (!t) throw new HttpError(404, '체험 시간이 지나 사진을 지웠어요. 처음부터 다시 시작해 주세요', { need: 'start' });
  return t;
}

function forget(ctx, id) {
  const r = ctx.db.app.run('UPDATE trials SET deleted_at=? WHERE id=? AND deleted_at IS NULL', now(), id);
  if (r.changes) submitJob(ctx.db, id, 'delete');
}

const uploaded = (ctx, t) => (ctx.storage.kind === 'local' ? ctx.storage.names(`uploads/${t.id}`) : []);

async function start(ctx, req, res) {
  startLimit('trial:' + clientIp(ctx, req));
  // 같은 브라우저의 이전 체험은 바로 지움
  const old = parseCookies(req)[COOKIE];
  if (old) {
    const t = ctx.db.app.get('SELECT id FROM trials WHERE key_hash=? AND deleted_at IS NULL', sha256(old));
    if (t) forget(ctx, t.id);
  }
  const live = ctx.db.app.get('SELECT COUNT(*) AS n FROM trials WHERE deleted_at IS NULL AND delete_at > ?', now()).n;
  if (live >= ctx.cfg.trialMaxActive) throw new HttpError(503, '지금 체험하는 분이 많아요. 몇 분 뒤에 다시 시도해 주세요');
  const id = newId('t');
  const key = crypto.randomBytes(24).toString('base64url');
  const deleteAt = isoAfterMs(ctx.cfg.trialMinutes * 60_000);
  ctx.db.app.run('INSERT INTO trials (id, key_hash, ip_hash, created_at, delete_at) VALUES (?,?,?,?,?)',
    id, sha256(key), sha256('ip:' + clientIp(ctx, req)).slice(0, 16), now(), deleteAt);
  res.setHeader('Set-Cookie', cookie(COOKIE, key, { maxAge: ctx.cfg.trialMinutes * 60, secure: ctx.cfg.prod, path: PATH }));
  send(res, 201, { trial: { delete_at: deleteAt, max_photos: ctx.cfg.trialMaxPhotos } });
}

async function uploadPlan(ctx, req, res) {
  const t = current(ctx, req);
  if (lastJob(ctx.db, t.id, 'prepare')) throw new HttpError(409, '이미 분석을 시작했어요');
  const b = await readJson(req, 64 * 1024);
  const files = Array.isArray(b.files) ? b.files : [];
  if (!files.length) throw new HttpError(400, '올릴 파일 목록이 비었어요');
  const names = new Set([...uploaded(ctx, t), ...files.map((f) => String(f?.name || ''))]);
  if (names.size > ctx.cfg.trialMaxPhotos) throw new HttpError(400, `체험은 ${ctx.cfg.trialMaxPhotos}장까지예요`);
  const targets = files.map((f) => {
    const name = String(f.name || '');
    if (!NAME.test(name)) throw new HttpError(400, `JPG 파일 이름이 아니에요: ${name.slice(0, 60)}`);
    if (!(Number(f.size) > 0 && Number(f.size) <= ctx.cfg.maxUploadBytes)) throw new HttpError(400, `파일 크기가 맞지 않아요: ${name}`);
    const key = `uploads/${t.id}/${name}`;
    return { name, ...(ctx.storage.kind === 'local'
      ? { method: 'PUT', url: `${ctx.cfg.publicUrl}${PATH}/files/${encodeURIComponent(name)}` }
      : ctx.storage.uploadUrl(key)) };
  });
  send(res, 200, { targets, skip: [] });
}

async function uploadFile(ctx, req, res, { name }) {
  if (ctx.storage.kind !== 'local') throw new HttpError(404, '없는 주소예요');
  const t = current(ctx, req);
  if (!NAME.test(name)) throw new HttpError(400, 'JPG 파일 이름이 아니에요');
  if (lastJob(ctx.db, t.id, 'prepare')) throw new HttpError(409, '이미 분석을 시작했어요');
  const have = uploaded(ctx, t);
  if (!have.includes(name) && have.length >= ctx.cfg.trialMaxPhotos) throw new HttpError(400, `체험은 ${ctx.cfg.trialMaxPhotos}장까지예요`);
  await saveJpg(ctx, req, `uploads/${t.id}/${name}`);
  send(res, 200, { ok: true, name });
}

function analyze(ctx, req, res) {
  const t = current(ctx, req);
  if (activeJob(ctx.db, t.id) || lastJob(ctx.db, t.id, 'prepare')) throw new HttpError(409, '이미 분석을 시작했어요');
  if (ctx.storage.kind === 'local' && uploaded(ctx, t).length === 0) throw new HttpError(400, '올린 사진이 없어요');
  send(res, 202, { job: submitJob(ctx.db, t.id, 'prepare', { source: 'jpg' }) });
}

// 분석이 끝나면 구역마다 엔진이 고른 기준 컷을 보정값 없이(카메라 그대로) 기준으로 저장 → 'zone' 모드가 같은 구역 사진을 그 기준 컷에 맞춤
async function makeReady(ctx, t, prep) {
  const zones = Array.isArray(prep?.zones) ? prep.zones : [];
  for (const z of zones) {
    const r = await engine(ctx, 'PUT', `/v1/weddings/${t.id}/zones/${encodeURIComponent(z.zone)}/reference`, JSON.stringify({ auto: true }));   // 체험도 자동 값(기본값 = 대표님 손, 2026-12-09)
    if (!r.ok) throw new HttpError(502, '결과를 만들지 못했어요. 처음부터 다시 시도해 주세요');
  }
  ctx.db.app.run('UPDATE trials SET ready=1 WHERE id=?', t.id);
}

async function status(ctx, req, res) {
  const t = current(ctx, req);
  const out = { trial: { delete_at: t.delete_at, max_photos: ctx.cfg.trialMaxPhotos }, uploaded: uploaded(ctx, t).length };
  const prep = lastJob(ctx.db, t.id, 'prepare');
  if (!prep) return send(res, 200, { ...out, stage: 'uploading' });
  if (prep.state === 'failed' || prep.state === 'canceled') return send(res, 200, { ...out, stage: 'failed', job: jobView(prep) });
  if (prep.state !== 'done') return send(res, 200, { ...out, stage: 'analyzing', job: jobView(prep) });
  const result = JSON.parse(prep.result || '{}');
  if (!t.ready) await makeReady(ctx, t, result);
  const r = await engine(ctx, 'GET', `/v1/weddings/${t.id}/photos?limit=${ctx.cfg.trialMaxPhotos}`);
  const body = r.ok ? await r.json() : { items: [] };
  const zoneOf = new Map((result.zones || []).map((z) => [z.zone, z]));
  send(res, 200, { ...out, stage: 'ready', job: jobView(prep), zones: (result.zones || []).length,
    // 색온도 기록 없는 카메라(nowb, 02_prototype wsnap/worker.py)의 경고는 '이 사진만 따로 조정'(가입 뒤 기능)을 말하므로 빼고, 화면이 체험용 문장을 씀
    nowb: !!result.nowb,
    warnings: (Array.isArray(result.warnings) ? result.warnings : []).filter((w) => !(result.nowb && String(w).startsWith('이 카메라 JPG에는'))),
    photos: (body.items || []).map((p) => ({ id: p.id, name: p.name, zone: p.zone, is_ref: p.is_ref || zoneOf.get(p.zone)?.ref === p.id })) });
}

async function render(ctx, req, res, { pid }) {
  const t = current(ctx, req);
  if (!t.ready) throw new HttpError(409, '아직 분석 중이에요');
  if (!/^\d{1,9}$/.test(pid)) throw new HttpError(400, '사진 번호가 아니에요');
  const q = new URL(req.url, 'http://x').searchParams;
  const mode = q.get('mode') === 'before' ? 'before' : 'zone';
  const edge = Math.min(1600, Math.max(400, Number(q.get('edge')) || 1200));
  const r = await engine(ctx, 'GET', `/v1/weddings/${t.id}/photos/${pid}/render?mode=${mode}&edge=${edge}`);
  const buf = Buffer.from(await r.arrayBuffer());
  if (!r.ok) throw new HttpError(r.status === 404 ? 404 : 502, '그림을 만들지 못했어요');
  send(res, 200, buf, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=600' });
}

function remove(ctx, req, res) {
  const t = current(ctx, req);
  forget(ctx, t.id);
  res.setHeader('Set-Cookie', cookie(COOKIE, '', { maxAge: 0, secure: ctx.cfg.prod, path: PATH }));
  send(res, 200, { ok: true });
}

/** 1시간 지난 체험 지우기(서버 타이머가 10분마다 부름) */
export function sweepTrials(ctx) {
  const rows = ctx.db.app.all('SELECT id FROM trials WHERE deleted_at IS NULL AND delete_at < ?', now());
  for (const r of rows) forget(ctx, r.id);
  return rows.length;
}

export function trialRoutes(router) {
  router.add('POST', PATH, start)
    .add('GET', PATH, status)
    .add('DELETE', PATH, remove)
    .add('POST', `${PATH}/uploads`, uploadPlan)
    .add('PUT', `${PATH}/files/:name`, uploadFile)
    .add('POST', `${PATH}/analyze`, analyze)
    .add('GET', `${PATH}/photos/:pid/render`, render);
}
