// 베타 운영(2026-12-09): 초대 코드 가입, 비밀번호 다시 만들기, 의견 보내기, 운영자 명령. 엔진 없이 API 서버만.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { createApp } from '../src/server.js';
import { createInvite, createReset, listFeedback } from '../src/beta.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wsnap-beta-'));
let app, base, fakeOAuth, googleUser = { sub: 'g-1', email: 'g1@example.com' };
const listen = (srv) => new Promise((r) => srv.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${srv.address().port}`)));

before(async () => {
  fakeOAuth = http.createServer((req, res) => {
    req.resume(); req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (req.url.startsWith('/token')) return res.end(JSON.stringify({ access_token: 'AT' }));
      res.end(JSON.stringify({ ...googleUser, email_verified: true, name: '구글 작가' }));
    });
  });
  const o = await listen(fakeOAuth);
  app = createApp({
    port: 0, host: '127.0.0.1', prod: false, quiet: true, webOrigin: 'http://web.test', publicUrl: 'http://api.test',
    appDb: path.join(tmp, 'app.sqlite'), jobsDb: path.join(tmp, 'jobs.sqlite'), storageDir: path.join(tmp, 'storage'), r2: null,
    engineUrl: 'http://127.0.0.1:9', engineKey: 'k', sessionDays: 30, freeWeddings: 1, maxPhotos: 5, retentionDays: 14,
    inviteOnly: true,
    google: { clientId: 'cid', clientSecret: 'cs', authUrl: `${o}/auth`, tokenUrl: `${o}/token`, userUrl: `${o}/user` },
    kakao: null,
  });
  base = await listen(app.server);
});
after(() => { app.close(); fakeOAuth.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

async function call(method, p, { token, json, headers = {} } = {}) {
  const h = { ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  if (json) h['Content-Type'] = 'application/json';
  const r = await fetch(base + p, { method, headers: h, body: json ? JSON.stringify(json) : undefined, redirect: 'manual' });
  const ct = r.headers.get('content-type') || '';
  return { status: r.status, headers: r.headers, body: ct.includes('json') ? await r.json() : null };
}
const signup = (email, invite) => call('POST', '/api/auth/signup', { json: { email, password: 'password123', agree: true, invite } });

test('초대 전용: 로그인 화면 설정값', async () => {
  const r = await call('GET', '/api/auth/options');
  assert.deepEqual(r.body, { invite_only: true, google: true, kakao: false });
});

test('초대 코드: 없으면 403, 한 코드로 한 명만, 대소문자·빈칸 무시', async () => {
  let r = await signup('none@example.com');
  assert.equal(r.status, 403); assert.equal(r.body.code, 'invite');
  assert.equal((await signup('bad@example.com', 'nope')).status, 403);
  const c = createInvite(app.ctx.db, '인스타 테스트');
  r = await signup('one@example.com', ` ${c.toUpperCase()} `);
  assert.equal(r.status, 201);
  const row = app.ctx.db.app.get('SELECT used_by FROM invites WHERE code=?', c);
  assert.equal(row.used_by, r.body.user.id);
  r = await signup('two@example.com', c);
  assert.equal(r.status, 403);
  assert.equal(app.ctx.db.app.get('SELECT 1 AS x FROM users WHERE email=?', 'two@example.com'), undefined);   // 계정도 안 생김
  assert.equal((await call('POST', '/api/auth/login', { json: { email: 'one@example.com', password: 'password123' } })).status, 200);   // 로그인은 초대와 상관없음
});

/** 가짜 구글로 로그인: start(?invite) → callback. 돌아간 주소를 돌려줌 */
async function googleLogin(invite) {
  let r = await call('GET', `/api/auth/google/start${invite ? `?invite=${invite}` : ''}`);
  const state = new URL(r.headers.get('location')).searchParams.get('state');
  const ck = r.headers.get('set-cookie').split(';')[0];
  r = await call('GET', `/api/auth/google/callback?code=x&state=${state}`, { headers: { Cookie: ck } });
  return r.headers.get('location');
}

test('카카오·구글: 새 계정은 초대가 필요, 이미 있는 계정은 그대로 로그인', async () => {
  googleUser = { sub: 'g-new', email: 'gnew@example.com' };
  assert.equal(await googleLogin(), 'http://web.test/login?error=invite');
  assert.equal(app.ctx.db.app.get('SELECT 1 AS x FROM users WHERE email=?', 'gnew@example.com'), undefined);
  const c = createInvite(app.ctx.db);
  assert.equal(await googleLogin(c), 'http://web.test/weddings');
  assert.ok(app.ctx.db.app.get('SELECT used_by FROM invites WHERE code=?', c).used_by);
  assert.equal(await googleLogin(), 'http://web.test/weddings');          // 다시 로그인: 초대 필요 없음
  googleUser = { sub: 'g-other', email: 'one@example.com' };               // 이메일로 가입한 계정에 구글 연결: 초대 필요 없음
  assert.equal(await googleLogin(), 'http://web.test/weddings');
  googleUser = { sub: 'g-third', email: 'third@example.com' };
  assert.equal(await googleLogin(c), 'http://web.test/login?error=invite');   // 이미 쓴 코드
});

test('비밀번호 다시 만들기: 한 번만, 기존 로그인 끊김, 만료', async () => {
  const old = (await call('POST', '/api/auth/login', { json: { email: 'one@example.com', password: 'password123' } })).body.token;
  assert.equal(createReset(app.ctx.db, 'nobody@example.com'), null);
  const t = createReset(app.ctx.db, 'One@Example.com ');
  assert.equal((await call('POST', '/api/auth/reset', { json: { token: t, password: 'short' } })).status, 400);
  let r = await call('POST', '/api/auth/reset', { json: { token: t, password: 'newpass999' } });
  assert.equal(r.status, 200); assert.ok(r.body.token);
  assert.equal((await call('GET', '/api/me', { token: old })).status, 401);
  assert.equal((await call('POST', '/api/auth/login', { json: { email: 'one@example.com', password: 'password123' } })).status, 401);
  assert.equal((await call('POST', '/api/auth/login', { json: { email: 'one@example.com', password: 'newpass999' } })).status, 200);
  assert.equal((await call('POST', '/api/auth/reset', { json: { token: t, password: 'again12345' } })).status, 400);   // 두 번째
  const t2 = createReset(app.ctx.db, 'one@example.com');
  app.ctx.db.app.run("UPDATE password_resets SET expires_at='2000-01-01T00:00:00+00:00' WHERE used_at IS NULL");
  assert.equal((await call('POST', '/api/auth/reset', { json: { token: t2, password: 'again12345' } })).status, 400);  // 만료
  assert.equal((await call('POST', '/api/auth/reset', { json: { token: 'made-up', password: 'again12345' } })).status, 400);
  const t3 = createReset(app.ctx.db, 'one@example.com'), t4 = createReset(app.ctx.db, 'one@example.com');   // 새 링크를 만들면 옛 링크는 못 씀
  assert.equal((await call('POST', '/api/auth/reset', { json: { token: t3, password: 'again12345' } })).status, 400);
  assert.equal((await call('POST', '/api/auth/reset', { json: { token: t4, password: 'again12345' } })).status, 200);
});

test('의견 보내기: 로그인 필요, 남의 결혼식 id·이상한 경로는 버림', async () => {
  const c = createInvite(app.ctx.db);
  const A = (await signup('fb@example.com', c)).body.token;
  const other = createInvite(app.ctx.db);
  const B = (await signup('fb2@example.com', other)).body.token;
  const wB = (await call('POST', '/api/weddings', { token: B, json: { title: '남의 결혼식' } })).body.wedding.id;
  const wA = (await call('POST', '/api/weddings', { token: A, json: { title: '내 결혼식' } })).body.wedding.id;
  assert.equal((await call('POST', '/api/feedback', { json: { text: 'hi' } })).status, 401);
  assert.equal((await call('POST', '/api/feedback', { token: A, json: { text: '   ' } })).status, 400);
  assert.equal((await call('POST', '/api/feedback', { token: A, json: { text: 'x'.repeat(2001) } })).status, 400);
  assert.equal((await call('POST', '/api/feedback', { token: A, json: { text: '기준 사진이 헷갈려요', path: `/w/${wA}/reference`, wedding_id: wA } })).status, 201);
  assert.equal((await call('POST', '/api/feedback', { token: A, json: { text: '두 번째\u001b]52;c;eA==\u0007', path: 'javascript:alert(1)', wedding_id: wB } })).status, 201);
  const [second, first] = listFeedback(app.ctx.db, 10);
  assert.equal(first.text, '기준 사진이 헷갈려요'); assert.equal(first.wedding_id, wA); assert.equal(first.path, `/w/${wA}/reference`);
  assert.equal(second.wedding_id, null); assert.equal(second.path, null); assert.equal(second.text, '두 번째]52;c;eA==');
});

test('운영자 명령: 초대 주소·목록·비밀번호 주소·의견', () => {
  const env = { ...process.env, APP_DB: path.join(tmp, 'app.sqlite'), JOBS_DB: path.join(tmp, 'jobs.sqlite'), WEB_ORIGIN: 'https://hantone.test', INVITE_ONLY: '1' };
  const run = (...a) => execFileSync(process.execPath, [path.join(import.meta.dirname, '../scripts/admin.mjs'), ...a], { env, encoding: 'utf8' });
  const out = run('invite', '인스타 @someone');
  const m = /^https:\/\/hantone\.test\/login\?mode=signup&invite=([a-z0-9]{10})$/m.exec(out);
  assert.ok(m, out);
  assert.match(run('invites'), new RegExp(`${m[1]}.*안 씀.*인스타 @someone`));
  assert.match(run('reset', 'fb@example.com'), /^https:\/\/hantone\.test\/login\/reset#token=[\w-]{43}$/m);
  assert.throws(() => run('reset', 'nobody@example.com'));
  assert.match(run('feedback', '5'), /기준 사진이 헷갈려요/);
  assert.doesNotMatch(run('feedback', '5'), /\u001b/);
});
