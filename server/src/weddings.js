// 결혼식: 만들기·목록·업로드·작업(분석·학습·내보내기)·다운로드·삭제, 엔진 API 중계, 체험/결제 확인, 14일 자동 삭제.
import fs from 'node:fs';
import { readExif } from './exif.js';
import path from 'node:path';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { HttpError, send, readJson, readBody, cookie } from './http.js';
import { requireUser, checkPassword, readPrefs } from './auth.js';
import { newId, now, isoAfter, submitJob, jobView, activeJob, lastJob } from './db.js';

export const NAME = /^[A-Za-z0-9가-힣._ ()\-]{1,120}\.(jpe?g)$/i;
const subActive = (u) => !!u.sub_until && u.sub_until > now();

/** 갤러리 파일(작은 그림·원본)이 있는 마지막 내보내기. 워커가 결과에 {gallery: {prefix, names}}를 남김 */
export function galleryExport(ctx, wid) {
  const rows = ctx.db.jobs.all("SELECT * FROM jobs WHERE wedding_id=? AND kind='export' AND state='done' ORDER BY created_at DESC LIMIT 10", wid);
  for (const j of rows) {
    const r = JSON.parse(j.result || '{}');
    if (r.gallery && Array.isArray(r.gallery.names) && r.gallery.names.length) return { job: j, prefix: r.gallery.prefix, names: r.gallery.names };
  }
  return null;
}

/** 신랑·신부 하트 수 — 지금 갤러리에 있는 사진만 셈(다운로드 파일을 다시 만들어 빠진 사진의 하트는 기록만 남고 세지 않음) */
export function pickedCount(ctx, wid, names) {
  if (!names) return 0;
  const set = new Set(names);
  return ctx.db.app.all('SELECT name FROM share_picks WHERE wedding_id=? AND picked=1', wid).filter((p) => set.has(p.name)).length;
}

export function wedding(ctx, user, id) {
  const w = ctx.db.app.get('SELECT * FROM weddings WHERE id=? AND user_id=? AND deleted_at IS NULL', id, user.id);
  if (!w) throw new HttpError(404, '결혼식을 찾을 수 없어요');
  return w;
}

function stage(ctx, w) {
  // 결혼식 보관 기간이 지나 원본·결과는 지웠고 신랑·신부 링크만 남은 상태(2026-12-08)
  if (w.work_deleted_at) return { stage: 'link_only' };
  const act = activeJob(ctx.db, w.id);
  if (act) return { stage: { prepare: 'analyzing', learn: 'learning', export: 'exporting', delete: 'deleting' }[act.kind] || act.kind,
    job: jobView(act) };
  const prep = lastJob(ctx.db, w.id, 'prepare');
  if (!prep) return { stage: 'uploading' };
  if (prep.state === 'failed') return { stage: 'analyze_failed', job: jobView(prep) };
  if (prep.state !== 'done') return { stage: 'uploading' };
  // 마지막으로 '끝난' 내보내기: 필터를 바꿔 다시 만들다 멈추거나 실패해도 이미 만든 ZIP은 그대로 받을 수 있게(7차)
  const ex = ctx.db.jobs.get("SELECT * FROM jobs WHERE wedding_id=? AND kind='export' AND state='done' ORDER BY created_at DESC LIMIT 1", w.id);
  if (ex) return { stage: 'exported', job: jobView(ex) };
  return { stage: 'editing' };
}

function view(ctx, w) {
  return { id: w.id, title: w.title, paid: !!w.paid, paid_via: w.paid_via, created_at: w.created_at, delete_at: w.delete_at,
    uploaded: ctx.storage.kind === 'local' ? ctx.storage.count(`uploads/${w.id}`) : null, planned: w.planned ?? null,
    share_submitted_at: w.share_submitted_at ?? null, share_until: w.share_token ? (w.share_until || w.delete_at) : null,
    // 목록 줄의 신랑·신부 현황(2026-12-09): 링크가 있거나 셀렉을 마쳤으면 고른 장수까지
    share_open: !!w.share_token, share_opened_at: w.share_token ? w.share_opened_at ?? null : null, share_limit: w.share_limit ?? null,
    ...(w.share_token || w.share_submitted_at ? { share_picked: pickedCount(ctx, w.id, galleryExport(ctx, w.id)?.names) } : {}), ...stage(ctx, w) };
}

// ---------- 결혼식 ----------
async function list(ctx, req, res) {
  const u = requireUser(ctx, req);
  const rows = ctx.db.app.all('SELECT * FROM weddings WHERE user_id=? AND deleted_at IS NULL ORDER BY created_at DESC', u.id);
  const out = rows.map((w) => view(ctx, w));
  // 보정 중인 결혼식은 '다음 할 일'(기준 사진·직접 맞추기·전체 확인)로 바로 가게 진행 상태를 붙임(2026-12-09 점검:
  // 목록에는 없어서 기준 사진을 하나도 저장하지 않았는데도 전체 확인으로 갔음). 엔진이 늦거나 꺼져 있으면 붙이지 않음
  await Promise.all(out.filter((w) => w.stage === 'editing').map(async (w) => {
    const r = await Promise.race([engine(ctx, 'GET', `/v1/weddings/${w.id}/status`).catch(() => null),
      new Promise((ok) => setTimeout(() => ok(null), 3000).unref())]);   // 목록이 엔진 때문에 늦지 않게 3초까지만
    if (r?.ok) w.progress = await r.json().catch(() => undefined);
  }));
  send(res, 200, { weddings: out });
}

async function create(ctx, req, res) {
  const u = requireUser(ctx, req);
  const b = await readJson(req);
  const title = String(b.title || '').trim().slice(0, 80) || '이름 없는 결혼식';
  const id = newId('w');
  ctx.db.app.run('INSERT INTO weddings (id, user_id, title, created_at, delete_at) VALUES (?,?,?,?,?)',
    id, u.id, title, now(), isoAfter(ctx.cfg.retentionDays));
  send(res, 201, { wedding: view(ctx, wedding(ctx, u, id)) });
}

async function detail(ctx, req, res, { id }) {
  const u = requireUser(ctx, req);
  const w = wedding(ctx, u, id);
  const out = view(ctx, w);
  // 학습·내보내는 중에도 장수 등을 보여 줌(2026-11-23: 내보내는 동안 '사진 -'로 보이던 것)
  if (['editing', 'learning', 'exporting', 'exported'].includes(out.stage)) {
    const r = await engine(ctx, 'GET', `/v1/weddings/${w.id}/status`);
    if (r.ok) out.progress = await r.json();
  }
  const jobs = ctx.db.jobs.all('SELECT * FROM jobs WHERE wedding_id=? ORDER BY created_at DESC LIMIT 20', w.id).map(jobView);
  send(res, 200, { wedding: out, jobs, can_download: !!w.paid || u.free_weddings_left > 0 || subActive(u),
    price_krw: ctx.cfg.pricePerWeddingKrw, sub_krw: ctx.cfg.subscriptionKrw, sub_until: subActive(u) ? u.sub_until : null });
}

// 결혼식 삭제 표시 + 신랑·신부 링크와 그들이 남긴 고르기·메모도 지움(사진과 함께 사라져야 할 개인 정보)
function forget(ctx, wid) {
  ctx.db.app.tx(() => {
    ctx.db.app.run('UPDATE weddings SET deleted_at=?, share_token=NULL, share_key=NULL, share_pin=NULL, share_limit=NULL, share_submitted_at=NULL, share_opened_at=NULL, share_seen_at=NULL WHERE id=?', now(), wid);
    ctx.db.app.run('DELETE FROM share_picks WHERE wedding_id=?', wid);
  });
}

function remove(ctx, req, res, { id }) {
  const u = requireUser(ctx, req);
  const w = wedding(ctx, u, id);
  needIdle(ctx, w);   // 분석·적용·파일 만들기 중에 지우면 작업과 지우기가 겹침 → 끝난 뒤에(화면도 그때만 '지우기'를 켬, 2026-12-09)
  forget(ctx, w.id);
  const job = submitJob(ctx.db, w.id, 'delete');
  send(res, 202, { ok: true, job });
}

// ---------- 계정 탈퇴 (2026-11-24) ----------
// 결혼식마다 delete 작업(올린 사진·결과·작업 폴더)을 넣고, 작가 필터를 지우고, 로그인 정보를 지움.
// 결제 기록 보관 의무 때문에 users 행은 남기되 이메일·이름·비밀번호를 비우고 deleted_at을 남김.
async function deleteAccount(ctx, req, res) {
  const u = requireUser(ctx, req);
  const b = await readJson(req);
  if (u.password_hash) {
    if (!checkPassword(String(b.password || ''), u.password_hash)) throw new HttpError(401, '비밀번호가 맞지 않아요');
  } else if (String(b.confirm || '') !== '탈퇴') {
    throw new HttpError(400, "확인을 위해 '탈퇴'라고 입력해 주세요");
  }
  const ws = ctx.db.app.all('SELECT id FROM weddings WHERE user_id=? AND deleted_at IS NULL', u.id);
  for (const w of ws) {
    forget(ctx, w.id);
    submitJob(ctx.db, w.id, 'delete');
  }
  // 작가 필터(엔진 폴더). 엔진이 꺼져 있어도 탈퇴는 진행하고, 남은 필터는 다음 정리 때 지움
  await engine(ctx, 'DELETE', `/v1/users/${u.id}`).catch(() => null);
  ctx.db.app.tx(() => {
    ctx.db.app.run('DELETE FROM sessions WHERE user_id=?', u.id);
    ctx.db.app.run('DELETE FROM oauth_accounts WHERE user_id=?', u.id);
    ctx.db.app.run('DELETE FROM user_prefs WHERE user_id=?', u.id);
    ctx.db.app.run('UPDATE users SET email=NULL, name=NULL, password_hash=NULL, deleted_at=? WHERE id=?', now(), u.id);
  });
  res.setHeader('Set-Cookie', cookie('ws_session', '', { maxAge: 0, secure: ctx.cfg.prod }));
  send(res, 200, { ok: true, weddings_deleted: ws.length });
}

// ---------- 업로드 ----------
// 분석을 시작하면 더 올릴 수 없음. 단, 분석이 실패했거나 멈췄으면 빠진 사진을 더 올리고 다시 분석(2026-12-09 대표님). 이미 올린 이름은 건너뜀.
// 다시 분석하면 워커가 새로 올린 사진까지 받아 이어서 분석함(엔진은 이름으로 겹치지 않게 넣음).
function canUpload(ctx, w, msg) {
  const p = lastJob(ctx.db, w.id, 'prepare');
  if (p && !['failed', 'canceled'].includes(p.state)) throw new HttpError(409, msg);
  needIdle(ctx, w);
}
async function uploadPlan(ctx, req, res, { id }) {
  const u = requireUser(ctx, req);
  const w = wedding(ctx, u, id);
  canUpload(ctx, w, '이미 분석을 시작한 결혼식에는 사진을 더 올릴 수 없어요');
  const b = await readJson(req, 1024 * 1024);
  const files = Array.isArray(b.files) ? b.files : [];
  if (!files.length) throw new HttpError(400, '올릴 파일 목록이 비었어요');
  // 이미 올린 이름을 다시 올리는 것(멈춘 뒤 같은 폴더 다시 올리기)은 장수에 두 번 세지 않음
  const asked = new Set(files.map((f) => String(f?.name || '')));
  const stored = ctx.storage.kind === 'local' ? ctx.storage.names(`uploads/${w.id}`) : [];
  const have = stored.filter((n) => !asked.has(n)).length;
  if (have + asked.size > ctx.cfg.maxPhotos) throw new HttpError(400, `결혼식 1건은 ${ctx.cfg.maxPhotos}장까지예요`);
  // 이미 다 올라간 이름은 다시 올리지 않음(6차: 같은 폴더를 다시 넣으면 1,342장을 전부 다시 올렸음)
  const skip = stored.filter((n) => asked.has(n));
  const skipSet = new Set(skip);
  // 올리려던 장수 = 이번 목록 + 이전에 올린 다른 이름. 새로고침 뒤 "몇 장 빠졌는지" 보여 주는 데 씀
  const planned = asked.size + have;
  ctx.db.app.run('UPDATE weddings SET planned=? WHERE id=?', Math.max(planned, Number(w.planned) || 0), w.id);
  const targets = files.filter((f) => !skipSet.has(String(f?.name || ''))).map((f) => {
    const name = String(f.name || '');
    if (!NAME.test(name)) throw new HttpError(400, `JPG 파일 이름이 아니에요: ${name.slice(0, 60)}`);
    if (!(Number(f.size) > 0 && Number(f.size) <= ctx.cfg.maxUploadBytes)) throw new HttpError(400, `파일 크기가 맞지 않아요: ${name}`);
    return { name, ...ctx.storage.uploadUrl(`uploads/${w.id}/${name}`, w.id, name) };
  });
  send(res, 200, { targets, skip, note: '브라우저에서 긴 변 2400px로 줄이고, 원본 EXIF(메이커노트 포함)를 그대로 붙이고 회전 태그는 1로' });
}

// 개발용(로컬 저장소)만: 운영은 R2 미리 서명 주소로 바로 올림
async function uploadFile(ctx, req, res, { id, name }) {
  if (ctx.storage.kind !== 'local') throw new HttpError(404, '없는 주소예요');
  const u = requireUser(ctx, req);
  const w = wedding(ctx, u, id);
  if (!NAME.test(name)) throw new HttpError(400, 'JPG 파일 이름이 아니에요');
  canUpload(ctx, w, '이미 분석을 시작했어요');
  await saveJpg(ctx, req, `uploads/${w.id}/${name}`);
  send(res, 200, { ok: true, name });
}

/** 개발용(로컬 저장소): 요청 본문을 JPG 한 장으로 저장. 결혼식 업로드와 가입 전 체험이 같이 씀 */
export async function saveJpg(ctx, req, key) {
  const len = Number(req.headers['content-length'] || 0);
  if (!(len > 0 && len <= ctx.cfg.maxUploadBytes)) throw new HttpError(413, '파일이 비었거나 너무 커요');
  const dest = ctx.storage.path(key);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const tmp = `${dest}.part-${crypto.randomBytes(4).toString('hex')}`;
  // 올리다 끊기면 임시 파일을 남기지 않음
  try { await pipeline(req, fs.createWriteStream(tmp)); } catch (e) { fs.rmSync(tmp, { force: true }); throw e; }
  const head = fs.readFileSync(tmp).subarray(0, 3);
  if (!(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) { fs.rmSync(tmp); throw new HttpError(400, 'JPG 파일이 아니에요'); }
  fs.renameSync(tmp, dest);
}

// ---------- 작업 ----------
function needIdle(ctx, w) {
  const a = activeJob(ctx.db, w.id);
  if (a) throw new HttpError(409, `지금 ${{ prepare: '사진 분석하는', learn: '나머지 사진에 적용하는', export: '다운로드 파일 만드는', delete: '지우는' }[a.kind] || a.kind} 중이에요`, { job: jobView(a) });
}

function needPrepared(ctx, w) {
  const p = lastJob(ctx.db, w.id, 'prepare');
  if (!p || p.state !== 'done') throw new HttpError(409, '사진 분석이 끝난 뒤에 할 수 있어요');
}

function analyze(ctx, req, res, { id }) {
  const u = requireUser(ctx, req);
  const w = wedding(ctx, u, id);
  needIdle(ctx, w);
  const p = lastJob(ctx.db, w.id, 'prepare');
  if (p && p.state === 'done') throw new HttpError(409, '이미 분석했어요');
  if (ctx.storage.kind === 'local' && ctx.storage.count(`uploads/${w.id}`) === 0) throw new HttpError(400, '올린 사진이 없어요');
  send(res, 202, { job: submitJob(ctx.db, w.id, 'prepare', { source: 'jpg' }) });
}

// 옮기기는 1초 안팎이라 엔진 API에서 바로 하고, 기록만 jobs 표에 '끝남'으로 남김(단계 계산·화면은 예전과 같음).
// 2026-11-24(페르소나 5차): 워커 대기열로 보내면 다른 결혼식 내보내기(6분)가 끝날 때까지 3분 넘게 기다렸음.
async function learn(ctx, req, res, { id }) {
  const u = requireUser(ctx, req);
  const w = wedding(ctx, u, id);
  needIdle(ctx, w);
  needPrepared(ctx, w);
  const r = await engine(ctx, 'POST', `/v1/weddings/${w.id}/learn`, '{}');
  const body = await r.json().catch(() => ({}));
  const jid = submitJob(ctx.db, w.id, 'learn');
  if (!r.ok) {
    ctx.db.jobs.run("UPDATE jobs SET state='failed', message='실패', error=?, finished_at=? WHERE id=?", body.error || '옮기지 못했어요', now(), jid);
    throw new HttpError(r.status === 409 ? 409 : 502, body.error || '옮기지 못했어요');
  }
  ctx.db.jobs.run("UPDATE jobs SET state='done', progress=1, message='완료', result=?, started_at=?, finished_at=?, worker='engine-api' WHERE id=?",
    JSON.stringify(body), now(), now(), jid);
  send(res, 202, { job: jid });
}

async function exportJob(ctx, req, res, { id }) {
  const u = requireUser(ctx, req);
  const w = wedding(ctx, u, id);
  const b = await readJson(req);
  needIdle(ctx, w);
  needPrepared(ctx, w);
  // 학습 전에는 엔진이 내보내기를 거절함 → 체험·결제를 쓰기 전에 먼저 막음(2026-11-23: 실패한 작업에 체험이 소진되던 문제)
  const learned = lastJob(ctx.db, w.id, 'learn');
  if (!learned || learned.state !== 'done') throw new HttpError(409, '나머지 사진에 적용한 뒤에 다운로드 파일을 만들 수 있어요');
  // 학습 뒤에 기준 컷을 다시 고치면 엔진이 옮긴 값을 지움 → 작업 기록만 보면 '학습 완료'라 내보내기가 실패하던 문제(2026-11-23)
  const st = await engine(ctx, 'GET', `/v1/weddings/${w.id}/status`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (st && st.learned === false) throw new HttpError(409, "기준 사진을 고친 뒤에는 다시 적용해야 해요. 직접 맞추기 화면에서 '나머지 사진에 적용'을 눌러 주세요", { need: 'learn' });
  // 2026-12-09: 필터·피부 톤을 뺌(필터가 사진 한 장 시간의 약 3/4: 1,588장 10분 → 29~38분). 예전 화면이 보내도 무시하고 보정만.
  // 엔진(looks)은 그대로 두어 나중에 다시 켤 수 있게
  // 다운로드 권한: 이미 결제/체험 사용 → 통과, 월 무제한 기간이면 이 결혼식을 무제한으로, 체험이 남았으면 이 결혼식에 사용,
  // 아니면 결제 필요(402). 월 무제한을 체험보다 먼저 써서 무료 1건이 남아 있게 함
  if (!w.paid) {
    const used = ctx.db.app.tx(() => {
      if (subActive(u)) {
        ctx.db.app.run("UPDATE weddings SET paid=1, paid_via='subscription' WHERE id=?", w.id);
        return true;
      }
      const r = ctx.db.app.run('UPDATE users SET free_weddings_left=free_weddings_left-1 WHERE id=? AND free_weddings_left>0', u.id);
      if (r.changes) ctx.db.app.run("UPDATE weddings SET paid=1, paid_via='free' WHERE id=?", w.id);
      return r.changes > 0;
    });
    if (!used) throw new HttpError(402, '결제가 필요해요', { price_krw: ctx.cfg.pricePerWeddingKrw, sub_krw: ctx.cfg.subscriptionKrw });
  }
  const edge = Math.min(2400, Math.max(800, Number(b.edge) || 2400));
  send(res, 202, { job: submitJob(ctx.db, w.id, 'export', { look: null, look_name: null, user: u.id, edge, quality: 92 }) });
}

function jobGet(ctx, req, res, { id, jobId }) {
  const u = requireUser(ctx, req);
  const w = wedding(ctx, u, id);
  const j = ctx.db.jobs.get('SELECT * FROM jobs WHERE id=? AND wedding_id=?', jobId, w.id);
  if (!j) throw new HttpError(404, '작업을 찾을 수 없어요');
  send(res, 200, { job: jobView(j) });
}

function jobCancel(ctx, req, res, { id, jobId }) {
  const u = requireUser(ctx, req);
  const w = wedding(ctx, u, id);
  const r = ctx.db.jobs.run(`UPDATE jobs SET state='canceled', message='취소됨', finished_at=? WHERE id=? AND wedding_id=?
                             AND state IN ('queued','running') AND kind != 'delete'`, now(), jobId, w.id);
  if (!r.changes) throw new HttpError(409, '취소할 수 없는 작업이에요');
  send(res, 200, { ok: true });
}

function download(ctx, req, res, { id, jobId }) {
  const u = requireUser(ctx, req);
  const w = wedding(ctx, u, id);
  if (!w.paid) throw new HttpError(402, '결제가 필요해요', { price_krw: ctx.cfg.pricePerWeddingKrw, sub_krw: ctx.cfg.subscriptionKrw });
  const j = ctx.db.jobs.get("SELECT * FROM jobs WHERE id=? AND wedding_id=? AND kind='export' AND state='done'", jobId, w.id);
  if (!j) throw new HttpError(404, '다운로드할 결과가 없어요');
  streamExport(ctx, res, w, j);
}

/** 내보낸 ZIP 보내기(작가 다운로드·신랑신부 링크가 같이 씀). 운영(R2)은 미리 서명 주소로 넘김 */
export function streamExport(ctx, res, w, j) {
  const key = JSON.parse(j.result).key;
  // 파일 이름에 못 쓰는 글자만 뺌(예전엔 괄호·쉼표·점까지 빠졌음 — 페르소나 4차)
  const clean = (s) => String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').replace(/\s+/g, ' ').trim();
  const ln = clean(JSON.parse(j.params || '{}').look_name);
  const fname = `${clean(w.title) || 'wedding'}${ln ? ` · ${ln}` : ''}.zip`;
  if (ctx.storage.kind !== 'local') {
    res.writeHead(302, { Location: ctx.storage.downloadUrl(key), 'Cache-Control': 'no-store' });
    return res.end();
  }
  const file = ctx.storage.path(key);
  if (!fs.existsSync(file)) throw new HttpError(404, '결과 파일이 지워졌어요');
  res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': fs.statSync(file).size,
    'Content-Disposition': `attachment; filename="wedding.zip"; filename*=UTF-8''${encodeURIComponent(fname)}` });
  fs.createReadStream(file).pipe(res);
}

// 개발용 결제(운영에서는 토스페이먼츠 웹훅이 이 자리를 대신함 — 아직 없음)
// plan: 'wedding'(이 결혼식 1건) | 'month'(월 무제한 30일: 이 결혼식 포함, 기간 안의 결혼식 모두)
async function devPay(ctx, req, res, { id }) {
  if (!ctx.cfg.devPayments) throw new HttpError(404, '없는 주소예요');
  const u = requireUser(ctx, req);
  const w = wedding(ctx, u, id);
  const b = await readJson(req).catch(() => ({}));
  const plan = b.plan === 'month' ? 'month' : 'wedding';
  const amount = plan === 'month' ? ctx.cfg.subscriptionKrw : ctx.cfg.pricePerWeddingKrw;
  ctx.db.app.tx(() => {
    ctx.db.app.run(`INSERT INTO payments (id, user_id, wedding_id, amount, currency, provider, status, provider_ref, created_at, updated_at)
                    VALUES (?,?,?,?,'KRW','dev','paid',?,?,?)`, newId('p'), u.id, w.id, amount, plan, now(), now());
    if (plan === 'month') {
      // 이미 기간 중이면 끝나는 날에 30일을 더함
      const from = subActive(u) ? Date.parse(u.sub_until) : Date.now();
      const until = new Date(from + 30 * 86400e3).toISOString().replace(/\.\d+Z$/, '+00:00');
      ctx.db.app.run('UPDATE users SET sub_until=? WHERE id=?', until, u.id);
    }
    if (!w.paid) ctx.db.app.run('UPDATE weddings SET paid=1, paid_via=? WHERE id=?', plan === 'month' ? 'subscription' : 'payment', w.id);
  });
  send(res, 200, { ok: true, plan });
}

// ---------- 내 작업 기록 (2026-12-08, 배울 점 5) ----------
// 결혼식마다 실제로 일어난 일만: 올린 장수·조명 구역·손보정 장수·내보낸 장수. "다음엔 손보정이 줄어든다" 같은 약속은 하지 않음
// (C2 시험에서 손보정 장수가 줄어든다는 근거는 없었음).
function history(ctx, req, res) {
  const u = requireUser(ctx, req);
  const rows = ctx.db.app.all('SELECT * FROM weddings WHERE user_id=? ORDER BY created_at DESC LIMIT 200', u.id);
  const res1 = (j) => { try { return j && j.result ? JSON.parse(j.result) : null; } catch { return null; } };
  const done = (wid, kind) => ctx.db.jobs.get("SELECT * FROM jobs WHERE wedding_id=? AND kind=? AND state='done' ORDER BY created_at DESC LIMIT 1", wid, kind);
  const weddings = rows.map((w) => {
    const prep = res1(done(w.id, 'prepare'));
    const learned = res1(done(w.id, 'learn'));
    const ex = res1(done(w.id, 'export'));
    const exports = ctx.db.jobs.get("SELECT COUNT(*) AS n FROM jobs WHERE wedding_id=? AND kind='export' AND state='done'", w.id).n;
    const picks = ctx.db.app.get('SELECT COUNT(*) AS n FROM share_picks WHERE wedding_id=? AND (picked=1 OR (note IS NOT NULL AND note != \'\'))', w.id).n;
    return { id: w.id, title: w.title, created_at: w.created_at, deleted: !!w.deleted_at, paid_via: w.paid_via,
      photos: prep?.photos ?? null, zones: Array.isArray(prep?.zones) ? prep.zones.length : null,
      fixes: learned?.n ?? null, exported_photos: ex?.photos ?? null, exports, couple_picks: picks };
  });
  const prefs = readPrefs(ctx, u.id);
  send(res, 200, { weddings, ref_style: prefs.refStyle || null,
    totals: { weddings: weddings.length, exported: weddings.filter((w) => w.exports > 0).length,
      photos_exported: weddings.reduce((a, w) => a + (w.exported_photos || 0), 0) } });
}

// ---------- 엔진 API 중계 ----------
export function engine(ctx, method, p, body, contentType = 'application/json') {
  return fetch(ctx.cfg.engineUrl + p, {
    method, headers: { 'X-Engine-Key': ctx.cfg.engineKey, ...(body ? { 'Content-Type': contentType } : {}) },
    body: body ?? undefined, signal: AbortSignal.timeout(30_000),
  }).catch(() => { throw new HttpError(503, '보정 엔진에 연결하지 못했어요'); });
}

async function relay(res, r, extra = {}) {
  const buf = Buffer.from(await r.arrayBuffer());
  send(res, r.status, r.headers.get('content-type')?.startsWith('application/json') ? JSON.parse(buf.toString('utf8')) : buf,
    { 'Content-Type': r.headers.get('content-type') || 'application/octet-stream', ...(r.ok ? extra : {}) });
}

function proxy({ write = false, withUser = false } = {}) {
  return async (ctx, req, res, params) => {
    const u = requireUser(ctx, req);
    const w = wedding(ctx, u, params.id);
    needPrepared(ctx, w);
    if (write) needIdle(ctx, w);
    const url = new URL(req.url, 'http://x');
    const rest = url.pathname.replace(`/api/weddings/${w.id}`, '');
    if (withUser) url.searchParams.set('user', u.id);
    let body = null;
    if (req.method === 'PUT' || req.method === 'POST') {
      const j = await readJson(req);
      if (withUser) j.user = u.id;
      body = JSON.stringify(j);
    }
    const qs = url.searchParams.toString();
    // 보정 전(카메라 JPG 그대로) 그림은 바뀌지 않음 → 브라우저가 하루 들고 있게(Space 원본 보기·버려질 장면·후보 사진, 2026-12-09).
    // 적용 결과(learn 등)는 다시 적용하면 같은 주소로 그림이 바뀌므로 지금처럼 저장하지 않음
    const keep = req.method === 'GET' && /^\/photos\/\d+\/render$/.test(rest) && url.searchParams.get('mode') === 'before';
    await relay(res, await engine(ctx, req.method, `/v1/weddings/${w.id}${rest}${qs ? '?' + qs : ''}`, body),
      keep ? { 'Cache-Control': 'private, max-age=86400' } : {});
  };
}

// 작가별 스타일 이어 쓰기(2026-11-25, 톤 보정 C2): 기준 컷을 저장하면 스타일 값(대비·채도·샤프닝·비네팅)을 계정에 기억해
// 다음 결혼식의 첫 기준 컷에서 '지난 결혼식 스타일 값 가져오기'로 씀. 노출·색온도·틴트·하이라이트·섀도는 장면마다 달라서 뺌
// (페르소나 시험 결혼식 3쌍: 같은 작가의 다음 결혼식 기준 컷과 스타일 값 차이 합 15~20 → 0~5).
// 2026-12-09: 색 균형(그림자·중간·밝은 부분 × 시안↔레드·마젠타↔그린·옐로↔블루)도 스타일 값
const STYLE_KEYS = ['contrast', 'saturation', 'sharpen', 'vignette',
  ...['sh', 'mid', 'hi'].flatMap((r) => ['r', 'g', 'b'].map((c) => `cb_${r}_${c}`))];
async function putReference(ctx, req, res, params) {
  const u = requireUser(ctx, req);
  const w = wedding(ctx, u, params.id);
  needPrepared(ctx, w);
  needIdle(ctx, w);
  const j = { ...(await readJson(req)), user: u.id };           // 작가 기록은 로그인한 작가에게만(2026-12-09)
  const r = await engine(ctx, 'PUT', `/v1/weddings/${w.id}/zones/${encodeURIComponent(params.z)}/reference`, JSON.stringify(j));
  const s = j?.settings;
  if (r.ok && s && typeof s === 'object') {
    const values = Object.fromEntries(STYLE_KEYS.map((k) => [k, Number(s[k] ?? 0)]));
    if (Object.values(values).every(Number.isFinite)) {
      const next = { ...readPrefs(ctx, u.id), refStyle: { wedding: w.id, title: w.title, values } };
      ctx.db.app.run('INSERT INTO user_prefs (user_id, data, updated_at) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at',
        u.id, JSON.stringify(next), now());
    }
  }
  await relay(res, r);
}

async function looks(ctx, req, res, params) {
  const u = requireUser(ctx, req);
  const url = new URL(req.url, 'http://x');
  const name = params.name ? `/${encodeURIComponent(params.name)}` : '';
  const q = new URLSearchParams({ user: u.id });
  if (url.searchParams.get('name')) q.set('name', url.searchParams.get('name'));
  let body = null; let ct = 'application/json';
  if (req.method === 'PUT') body = JSON.stringify(await readJson(req));
  if (req.method === 'POST') { body = await readBody(req, 1024 * 1024); ct = 'application/octet-stream'; }
  const p = req.method === 'POST' ? '/v1/looks/import-xmp' : `/v1/looks${name}`;
  await relay(res, await engine(ctx, req.method, `${p}?${q}`, body, ct));
}

// 촬영 정보(작업 화면 히스토그램 아래). 로컬 저장소만 — 운영(R2)에선 404, 화면은 그 줄을 숨김
async function exif(ctx, req, res, { id, name }) {
  const u = requireUser(ctx, req);
  const w = wedding(ctx, u, id);
  if (ctx.storage.kind !== 'local' || !NAME.test(name) || name.includes('/') || name.includes('..')) throw new HttpError(404, '없는 사진이에요');
  const file = ctx.storage.path(`uploads/${w.id}/${name}`);
  let head;
  try {
    const fd = fs.openSync(file, 'r');
    try { head = Buffer.alloc(128 * 1024); head = head.subarray(0, fs.readSync(fd, head, 0, head.length, 0)); } finally { fs.closeSync(fd); }
  } catch { throw new HttpError(404, '없는 사진이에요'); }
  send(res, 200, readExif(head) ?? {}, { 'Cache-Control': 'private, max-age=3600' });
}

// ---------- 14일 자동 삭제 ----------
// 2026-12-08: 신랑·신부 링크가 아직 열려 있으면 원본·작업 파일·ZIP만 지우고('trim') 링크용 사진·하트·메모는 링크가 닫힐 때 지움
export function sweepExpired(ctx) {
  const t = now();
  let n = 0;
  for (const w of ctx.db.app.all('SELECT * FROM weddings WHERE deleted_at IS NULL AND work_deleted_at IS NULL AND delete_at < ?', t)) {
    const linkOpen = w.share_token && (w.share_until || w.delete_at) > t && galleryExport(ctx, w.id);
    if (linkOpen) {
      ctx.db.app.run('UPDATE weddings SET work_deleted_at=? WHERE id=?', t, w.id);
      submitJob(ctx.db, w.id, 'trim');
    } else {
      forget(ctx, w.id);
      submitJob(ctx.db, w.id, 'delete');
    }
    n++;
  }
  // 링크만 남은 결혼식: 링크가 닫혔거나 작가가 링크를 껐으면 나머지도 지움
  for (const w of ctx.db.app.all(`SELECT id FROM weddings WHERE deleted_at IS NULL AND work_deleted_at IS NOT NULL
                                  AND (share_token IS NULL OR COALESCE(share_until, delete_at) < ?)`, t)) {
    forget(ctx, w.id);
    submitJob(ctx.db, w.id, 'delete');
    n++;
  }
  return n;
}

export function weddingRoutes(router) {
  const W = '/api/weddings/:id';
  router.add('GET', '/api/weddings', list)
    .add('POST', '/api/weddings', create)
    .add('GET', W, detail)
    .add('DELETE', W, remove)
    .add('DELETE', '/api/me', deleteAccount)
    .add('GET', '/api/me/history', history)
    .add('POST', `${W}/uploads`, uploadPlan)
    .add('PUT', `${W}/files/:name`, uploadFile)
    .add('POST', `${W}/analyze`, analyze)
    .add('POST', `${W}/learn`, learn)
    .add('POST', `${W}/export`, exportJob)
    .add('GET', `${W}/jobs/:jobId`, jobGet)
    .add('POST', `${W}/jobs/:jobId/cancel`, jobCancel)
    .add('GET', `${W}/download/:jobId`, download)
    .add('GET', `${W}/exif/:name`, exif)
    .add('POST', `${W}/pay/dev`, devPay)
    // 엔진 API 중계(보정 화면)
    .add('GET', `${W}/zones`, proxy({ withUser: true }))          // 장면마다 '자동' 값(작가 손, 2026-12-09)
    .add('GET', `${W}/zones/:z/candidates`, proxy())
    .add('PUT', `${W}/zones/:z/reference`, putReference)
    .add('GET', `${W}/fixes`, proxy())
    .add('PUT', `${W}/fixes/:pid`, proxy({ write: true }))
    .add('GET', `${W}/photos`, proxy())
    .add('GET', `${W}/suspects`, proxy())
    .add('GET', `${W}/discards`, proxy())                         // 버려질 장면(2026-12-09)
    .add('PUT', `${W}/decisions/:pid`, proxy({ write: true }))
    .add('POST', `${W}/select-done`, proxy({ write: true }))
    .add('GET', `${W}/photos/:pid/render`, proxy({ withUser: true }))
    .add('POST', `${W}/photos/:pid/render`, proxy({ withUser: true }))
    .add('POST', `${W}/photos/:pid/white`, proxy())          // 흰색 찍기(값만 계산, 저장 안 함)
    .add('GET', '/api/looks', looks)
    .add('PUT', '/api/looks/:name', looks)
    .add('DELETE', '/api/looks/:name', looks)
    .add('POST', '/api/looks/import-xmp', looks);
}
