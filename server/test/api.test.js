// node --test test/  — 파이썬 엔진 없이 API 서버만 시험(엔진·구글·카카오는 가짜 서버로 흉내).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createApp } from '../src/server.js';
import { presign } from '../src/storage.js';
import { hashPassword, checkPassword } from '../src/auth.js';
import { sweepExpired } from '../src/weddings.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wsnap-api-'));
let app, base, fakeEngine, fakeOAuth, engineCalls = [];

function listen(srv) { return new Promise((r) => srv.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${srv.address().port}`))); }

before(async () => {
  // 가짜 엔진 API: 받은 요청을 기록하고 간단히 답함
  fakeEngine = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
      engineCalls.push({ method: req.method, url: req.url, key: req.headers['x-engine-key'], body: b });
      if (req.url.includes('/render')) { res.writeHead(200, { 'Content-Type': 'image/jpeg' }); return res.end(Buffer.from([0xff, 0xd8, 0xff, 1])); }
      if (/\/photos(\?|$)/.test(req.url)) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ total: 2, items: [{ id: 1, name: 'a.jpg', zone: 0, is_ref: true }, { id: 2, name: 'b.jpg', zone: 0, is_ref: false }] }));
      }
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: true, path: req.url }));
    });
  });
  const engineUrl = await listen(fakeEngine);
  // 가짜 구글: 토큰·사용자 정보
  fakeOAuth = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (req.url.startsWith('/token')) return res.end(JSON.stringify({ access_token: new URLSearchParams(b).get('code') === 'good' ? 'AT1' : 'bad' }));
      if (req.url.startsWith('/user')) return res.end(JSON.stringify({ sub: 'g-123', email: 'oauth@example.com', email_verified: true, name: '구글 작가' }));
      res.end('{}');
    });
  });
  const oauthUrl = await listen(fakeOAuth);
  app = createApp({
    port: 0, host: '127.0.0.1', prod: false, quiet: true, webOrigin: 'http://web.test', publicUrl: 'http://api.test',
    appDb: path.join(tmp, 'app.sqlite'), jobsDb: path.join(tmp, 'jobs.sqlite'), storageDir: path.join(tmp, 'storage'), r2: null,
    engineUrl, engineKey: 'k123', sessionDays: 30, freeWeddings: 1, pricePerWeddingKrw: 14900, subscriptionKrw: 39000, maxPhotos: 5,
    trialMaxPhotos: 2, trialMinutes: 60, trialMaxActive: 3,
    maxUploadBytes: 1024 * 1024, retentionDays: 14, devPayments: true,
    google: { clientId: 'cid', clientSecret: 'cs', authUrl: `${oauthUrl}/auth`, tokenUrl: `${oauthUrl}/token`, userUrl: `${oauthUrl}/user` },
    kakao: null,
  });
  base = await listen(app.server);
});
after(() => { app.close(); fakeEngine.close(); fakeOAuth.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

async function call(method, p, { token, json, raw, headers = {}, redirect = 'follow' } = {}) {
  const h = { ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  if (json) h['Content-Type'] = 'application/json';
  const r = await fetch(base + p, { method, headers: h, body: json ? JSON.stringify(json) : raw, redirect });
  const ct = r.headers.get('content-type') || '';
  return { status: r.status, headers: r.headers, body: ct.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
}
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(500)]);
const finishJob = (id, result) => app.ctx.db.jobs.run("UPDATE jobs SET state='done', progress=1, result=? WHERE id=?", JSON.stringify(result), id);

test('AWS 서명 v4 미리 서명 주소: 공개 예제 값과 같음', () => {
  const u = presign({ method: 'GET', host: 'examplebucket.s3.amazonaws.com', bucket: '', key: 'test.txt', region: 'us-east-1',
    accessKeyId: 'AKIAIOSFODNN7EXAMPLE', secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', expires: 86400,
    date: new Date('2013-05-24T00:00:00Z') });
  assert.match(u, /X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404$/);
});

test('비밀번호 해시', () => {
  const h = hashPassword('correct horse');
  assert.ok(checkPassword('correct horse', h));
  assert.ok(!checkPassword('wrong', h));
});

let A, B, wid;
test('가입·로그인·내 정보·중복·틀린 비밀번호', async () => {
  let r = await call('POST', '/api/auth/signup', { json: { email: 'A@Example.com', password: 'short' } });
  assert.equal(r.status, 400);
  r = await call('POST', '/api/auth/signup', { json: { email: 'a@example.com', password: 'password123' } });
  assert.equal(r.status, 400);                                                                  // 약관 동의 없음
  r = await call('POST', '/api/auth/signup', { json: { email: 'a@example.com', password: 'password123', agree: true } });
  assert.equal(r.status, 201); A = r.body.token;
  assert.equal(app.ctx.db.app.get('SELECT terms_version FROM users WHERE email=?', 'a@example.com').terms_version, '2026-11-trial');
  assert.equal(r.body.user.free_weddings_left, 1);
  assert.match(r.headers.get('set-cookie'), /ws_session=.*HttpOnly; SameSite=Lax/);
  r = await call('POST', '/api/auth/signup', { json: { email: 'a@example.com', password: 'password123', agree: true } });
  assert.equal(r.status, 409);
  r = await call('POST', '/api/auth/login', { json: { email: 'a@example.com', password: 'nope-nope' } });
  assert.equal(r.status, 401);
  r = await call('POST', '/api/auth/signup', { json: { email: 'b@example.com', password: 'password456', agree: true } });
  B = r.body.token;
  r = await call('GET', '/api/me', { token: A });
  assert.equal(r.body.user.email, 'a@example.com');
  assert.equal((await call('GET', '/api/me')).status, 401);
});

test('결혼식 만들기·남의 결혼식 못 봄·업로드 검사', async () => {
  let r = await call('POST', '/api/weddings', { token: A, json: { title: '테스트 예식' } });
  assert.equal(r.status, 201); wid = r.body.wedding.id;
  assert.match(wid, /^w[a-z2-7]{12}$/);
  assert.equal(r.body.wedding.stage, 'uploading');
  assert.equal((await call('GET', `/api/weddings/${wid}`, { token: B })).status, 404);
  r = await call('POST', `/api/weddings/${wid}/uploads`, { token: A, json: { files: [{ name: '../evil.jpg', size: 10 }] } });
  assert.equal(r.status, 400);
  r = await call('POST', `/api/weddings/${wid}/uploads`, { token: A, json: { files: Array.from({ length: 6 }, (_, i) => ({ name: `${i}.jpg`, size: 10 })) } });
  assert.equal(r.status, 400);   // 장수 상한 5
  r = await call('POST', `/api/weddings/${wid}/uploads`, { token: A, json: { files: [{ name: 'IMG_0001.JPG', size: jpg.length }] } });
  assert.equal(r.status, 200);
  assert.equal(r.body.targets[0].url, `http://api.test/api/weddings/${wid}/files/IMG_0001.JPG`);
  r = await call('PUT', `/api/weddings/${wid}/files/IMG_0001.JPG`, { token: A, raw: jpg });
  assert.equal(r.status, 200);
  r = await call('PUT', `/api/weddings/${wid}/files/IMG_0002.JPG`, { token: A, raw: Buffer.from('not a jpeg at all') });
  assert.equal(r.status, 400);
  r = await call('PUT', `/api/weddings/${wid}/files/IMG_0003.JPG`, { token: B, raw: jpg });
  assert.equal(r.status, 404);
  assert.deepEqual(fs.readdirSync(path.join(tmp, 'storage/uploads', wid)), ['IMG_0001.JPG']);
  // 같은 폴더를 다시 넣으면 이미 올라간 이름은 건너뛰고, 올리려던 장수를 기억(6차)
  r = await call('POST', `/api/weddings/${wid}/uploads`, { token: A, json: { files: ['IMG_0001.JPG', 'IMG_0002.JPG', 'IMG_0003.JPG'].map((name) => ({ name, size: jpg.length })) } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.skip, ['IMG_0001.JPG']);
  assert.deepEqual(r.body.targets.map((t) => t.name), ['IMG_0002.JPG', 'IMG_0003.JPG']);
  r = await call('GET', `/api/weddings/${wid}`, { token: A });
  assert.equal(r.body.wedding.planned, 3);
  assert.equal(r.body.wedding.uploaded, 1);
});

test('분석이 실패하면 사진을 다시 올리고 다시 분석할 수 있음(2026-12-09)', async () => {
  const w = (await call('POST', '/api/weddings', { token: A, json: { title: '다시 올리기' } })).body.wedding.id;
  await call('POST', `/api/weddings/${w}/uploads`, { token: A, json: { files: [{ name: 'A1.JPG', size: jpg.length }] } });
  assert.equal((await call('PUT', `/api/weddings/${w}/files/A1.JPG`, { token: A, raw: jpg })).status, 200);
  const job = (await call('POST', `/api/weddings/${w}/analyze`, { token: A })).body.job;
  // 분석 중에는 못 올림
  assert.equal((await call('POST', `/api/weddings/${w}/uploads`, { token: A, json: { files: [{ name: 'A2.JPG', size: jpg.length }] } })).status, 409);
  app.ctx.db.jobs.run("UPDATE jobs SET state='failed', error='깨진 사진' WHERE id=?", job);
  assert.equal((await call('GET', `/api/weddings/${w}`, { token: A })).body.wedding.stage, 'analyze_failed');
  // 실패 뒤에는 더 올릴 수 있고, 다시 분석
  let r = await call('POST', `/api/weddings/${w}/uploads`, { token: A, json: { files: [{ name: 'A2.JPG', size: jpg.length }] } });
  assert.equal(r.status, 200); assert.deepEqual(r.body.targets.map((t) => t.name), ['A2.JPG']);
  assert.equal((await call('PUT', `/api/weddings/${w}/files/A2.JPG`, { token: A, raw: jpg })).status, 200);
  assert.equal((await call('GET', `/api/weddings/${w}`, { token: A })).body.wedding.uploaded, 2);
  assert.equal((await call('POST', `/api/weddings/${w}/analyze`, { token: A })).status, 202);
  assert.equal((await call('GET', `/api/weddings/${w}`, { token: A })).body.wedding.stage, 'analyzing');
  // 지우기: 분석 중에는 끝난 뒤에, 끝나면 바로 지워지고 목록에서 빠짐
  assert.equal((await call('DELETE', `/api/weddings/${w}`, { token: A })).status, 409);
  app.ctx.db.jobs.run("UPDATE jobs SET state='failed' WHERE wedding_id=? AND kind='prepare'", w);
  assert.equal((await call('DELETE', `/api/weddings/${w}`, { token: B })).status, 404);
  assert.equal((await call('DELETE', `/api/weddings/${w}`, { token: A })).status, 202);
  assert.equal((await call('GET', `/api/weddings/${w}`, { token: A })).status, 404);
  assert.ok(!(await call('GET', '/api/weddings', { token: A })).body.weddings.some((x) => x.id === w));
});

// 최소 EXIF JPG: FFD8 + APP1(Exif\0\0 + 리틀 엔디언 TIFF) — IFD0에 0x8769 → ExifIFD에 ISO·초점·조리개·노출
function exifJpg({ iso, focal, fnumber, exposure }) {
  const t = Buffer.alloc(8 + 2 + 12 + 4 + 2 + 12 * 4 + 4 + 8 * 3);
  t.write('II', 0); t.writeUInt16LE(42, 2); t.writeUInt32LE(8, 4);
  t.writeUInt16LE(1, 8);                                              // IFD0: 1개
  t.writeUInt16LE(0x8769, 10); t.writeUInt16LE(4, 12); t.writeUInt32LE(1, 14); t.writeUInt32LE(26, 18);
  t.writeUInt32LE(0, 22);
  let o = 26; t.writeUInt16LE(4, o); o += 2;                           // ExifIFD: 4개
  const data = o + 12 * 4 + 4;
  const ent = (tag, type, val) => { t.writeUInt16LE(tag, o); t.writeUInt16LE(type, o + 2); t.writeUInt32LE(1, o + 4); t.writeUInt32LE(val, o + 8); o += 12; };
  const rat = (i, [n, d]) => { t.writeUInt32LE(n, data + i * 8); t.writeUInt32LE(d, data + i * 8 + 4); return data + i * 8; };
  ent(0x829a, 5, rat(0, exposure)); ent(0x829d, 5, rat(1, fnumber)); ent(0x8827, 3, iso); ent(0x920a, 5, rat(2, focal));
  t.writeUInt32LE(0, o);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'binary'), t]);
  const len = Buffer.alloc(2); len.writeUInt16BE(body.length + 2);
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe1]), len, body, Buffer.from([0xff, 0xd9])]);
}

test('촬영 정보(EXIF): 올린 JPG에서 ISO·초점거리·조리개·셔터', async () => {
  const w = (await call('POST', '/api/weddings', { token: A, json: { title: 'EXIF' } })).body.wedding.id;
  await call('POST', `/api/weddings/${w}/uploads`, { token: A, json: { files: [{ name: 'IMG_1.jpg', size: 200 }, { name: 'plain.jpg', size: jpg.length }] } });
  assert.equal((await call('PUT', `/api/weddings/${w}/files/IMG_1.jpg`, { token: A, raw: exifJpg({ iso: 1600, focal: [35, 1], fnumber: [2, 1], exposure: [1, 160] }) })).status, 200);
  assert.equal((await call('PUT', `/api/weddings/${w}/files/plain.jpg`, { token: A, raw: jpg })).status, 200);
  let r = await call('GET', `/api/weddings/${w}/exif/IMG_1.jpg`, { token: A });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { iso: 1600, focal: 35, fnumber: 2, shutter: '1/160' });
  r = await call('GET', `/api/weddings/${w}/exif/plain.jpg`, { token: A });
  assert.equal(r.status, 200); assert.deepEqual(r.body, {});
  assert.equal((await call('GET', `/api/weddings/${w}/exif/%2e%2e%2fx.jpg`, { token: A })).status, 404);
  assert.equal((await call('GET', `/api/weddings/${w}/exif/none.jpg`, { token: A })).status, 404);
  assert.equal((await call('GET', `/api/weddings/${w}/exif/IMG_1.jpg`, { token: B })).status, 404);
});

test('작업 흐름: 분석 → 보정 화면 중계 → 학습 → 체험으로 내보내기 → 다운로드', async () => {
  assert.equal((await call('POST', `/api/weddings/${wid}/learn`, { token: A })).status, 409);         // 분석 전
  let r = await call('POST', `/api/weddings/${wid}/analyze`, { token: A });
  assert.equal(r.status, 202); const prep = r.body.job;
  const row = app.ctx.db.jobs.get('SELECT * FROM jobs WHERE id=?', prep);
  assert.equal(row.kind, 'prepare'); assert.equal(row.wedding_id, wid); assert.equal(JSON.parse(row.params).source, 'jpg');
  assert.equal((await call('POST', `/api/weddings/${wid}/analyze`, { token: A })).status, 409);       // 이미 진행 중
  assert.equal((await call('PUT', `/api/weddings/${wid}/files/X.jpg`, { token: A, raw: jpg })).status, 409);  // 분석 시작 뒤 업로드 막음
  assert.equal((await call('GET', `/api/weddings/${wid}`, { token: A })).body.wedding.stage, 'analyzing');
  finishJob(prep, { photos: 1 });                                                                      // 워커가 끝냈다고 흉내
  // 엔진 중계: 키를 붙이고, 렌더에는 작가 id를 넣음
  engineCalls = [];
  r = await call('GET', `/api/weddings/${wid}/zones`, { token: A });
  assert.equal(r.status, 200); assert.equal(r.body.path.split("?")[0], `/v1/weddings/${wid}/zones`);
  r = await call('GET', `/api/weddings/${wid}/photos/7/render?mode=learn&edge=400`, { token: A });
  assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/jpeg');
  assert.equal(r.headers.get('cache-control'), 'no-store');                                       // 적용 결과는 바뀔 수 있어 저장 안 함
  const meId = (await call('GET', '/api/me', { token: A })).body.user.id;
  assert.ok(engineCalls.every((c) => c.key === 'k123'));
  assert.match(engineCalls[0].url, new RegExp(`user=${meId}`));       // 장면 목록의 '자동' 값은 작가 손을 따름(2026-12-09)
  assert.match(engineCalls[1].url, new RegExp(`user=${meId}`));
  r = await call('GET', `/api/weddings/${wid}/photos/7/render?mode=before&edge=320`, { token: A });   // 카메라 JPG 그대로는 안 바뀜 → 브라우저가 들고 있음
  assert.equal(r.status, 200); assert.equal(r.headers.get('cache-control'), 'private, max-age=86400');
  r = await call('GET', `/api/weddings/${wid}/discards`, { token: A });                          // 버려질 장면 목록(2026-12-09)
  assert.equal(r.status, 200); assert.equal(r.body.path, `/v1/weddings/${wid}/discards`);
  assert.equal((await call('GET', `/api/weddings/${wid}/discards`, { token: B })).status, 404);
  r = await call('PUT', `/api/weddings/${wid}/zones/0/reference`, { token: A, json: { settings: { exposure: 0.2, sharpen: 20, contrast: 5 }, user: 'someone-else' } });
  assert.equal(r.status, 200);
  assert.deepEqual(JSON.parse(engineCalls.at(-1).body).settings, { exposure: 0.2, sharpen: 20, contrast: 5 });
  assert.equal(JSON.parse(engineCalls.at(-1).body).user, meId);         // 작가 기록은 로그인한 작가에게만(보낸 user는 무시)
  // 작가별 스타일 이어 쓰기(C2): 기준 컷 스타일 값이 계정에 남고, 다른 작가에게는 없음. 화면에서 직접 바꿀 수는 없음
  let pr = (await call('GET', '/api/me/prefs', { token: A })).body.prefs.refStyle;
  const cb0 = Object.fromEntries(['sh', 'mid', 'hi'].flatMap((r) => ['r', 'g', 'b'].map((c) => [`cb_${r}_${c}`, 0])));   // 색 균형(2026-12-09)
  assert.deepEqual(pr.values, { contrast: 5, saturation: 0, sharpen: 20, vignette: 0, ...cb0 }); assert.equal(pr.wedding, wid);
  assert.equal((await call('GET', '/api/me/prefs', { token: B })).body.prefs.refStyle, undefined);
  await call('PUT', '/api/me/prefs', { token: A, json: { refStyle: { wedding: 'x', title: 'x', values: {} } } });
  assert.equal((await call('GET', '/api/me/prefs', { token: A })).body.prefs.refStyle.wedding, wid);
  assert.equal((await call('GET', `/api/weddings/${wid}/zones`, { token: B })).status, 404);           // 남의 결혼식 중계 안 됨
  r = await call('POST', `/api/weddings/${wid}/learn`, { token: A });
  assert.equal(r.status, 202);
  // 옮기기는 엔진 API에서 바로 끝남(2026-11-24): 작업 기록은 곧바로 '끝남', 엔진에 learn 요청이 감
  assert.equal((await call('GET', `/api/weddings/${wid}/jobs/${r.body.job}`, { token: A })).body.job.state, 'done');
  assert.ok(engineCalls.some((c) => c.method === 'POST' && c.url === `/v1/weddings/${wid}/learn`));
  // 내보내기: 체험 1건 사용
  r = await call('POST', `/api/weddings/${wid}/export`, { token: A, json: { look: 'spring_film' } });
  assert.equal(r.status, 202); const ex = r.body.job;
  assert.equal(JSON.parse(app.ctx.db.jobs.get('SELECT params FROM jobs WHERE id=?', ex).params).user, meId);
  assert.equal((await call('GET', '/api/me', { token: A })).body.user.free_weddings_left, 0);
  const key = `results/${wid}/${ex}.zip`;
  fs.mkdirSync(path.join(tmp, 'storage/results', wid), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'storage', key), 'PK-zip');
  finishJob(ex, { key, bytes: 6, photos: 1 });
  r = await call('GET', `/api/weddings/${wid}/download/${ex}`, { token: A });
  assert.equal(r.status, 200); assert.equal(r.body.toString(), 'PK-zip');
  assert.match(r.headers.get('content-disposition'), /attachment/);
  assert.equal((await call('GET', `/api/weddings/${wid}/download/${ex}`, { token: B })).status, 404);
  // 다시 만들다 멈춰도 먼저 만든 ZIP은 그대로(7차). 필터는 뺐으니(2026-12-09) 예전 화면이 필터를 보내도 보정만
  r = await call('POST', `/api/weddings/${wid}/export`, { token: A, json: { look: 'clear_morning', look_name: '맑은 아침' } });
  assert.equal(r.status, 202);
  assert.deepEqual((({ look, look_name }) => ({ look, look_name }))(JSON.parse(app.ctx.db.jobs.get('SELECT params FROM jobs WHERE id=?', r.body.job).params)), { look: null, look_name: null });
  assert.equal((await call('POST', `/api/weddings/${wid}/jobs/${r.body.job}/cancel`, { token: A })).status < 300, true);
  r = await call('GET', `/api/weddings/${wid}`, { token: A });
  assert.equal(r.body.wedding.stage, 'exported');
  assert.equal(r.body.wedding.job.id, ex);
  assert.equal(r.body.jobs.find((j) => j.kind === 'export').look_name, null);
  assert.equal((await call('GET', `/api/weddings/${wid}/download/${ex}`, { token: A })).status, 200);
});

test('두 번째 결혼식은 결제 필요(402) → 개발용 결제 → 내보내기 → 취소', async () => {
  let r = await call('POST', '/api/weddings', { token: A, json: { title: '두 번째' } });
  const w2 = r.body.wedding.id;
  await call('PUT', `/api/weddings/${w2}/files/a.jpg`, { token: A, raw: jpg });
  const p = (await call('POST', `/api/weddings/${w2}/analyze`, { token: A })).body.job;
  finishJob(p, {});
  r = await call('POST', `/api/weddings/${w2}/export`, { token: A, json: {} });
  assert.equal(r.status, 409);                                    // 학습 전: 결제·체험 쓰기 전에 거절
  assert.equal((await call('POST', `/api/weddings/${w2}/learn`, { token: A })).status, 202);
  r = await call('POST', `/api/weddings/${w2}/export`, { token: A, json: {} });
  assert.equal(r.status, 402); assert.equal(r.body.price_krw, 14900);
  assert.equal((await call('POST', `/api/weddings/${w2}/pay/dev`, { token: A })).status, 200);
  r = await call('POST', `/api/weddings/${w2}/export`, { token: A, json: {} });
  assert.equal(r.status, 202);
  assert.equal((await call('POST', `/api/weddings/${w2}/jobs/${r.body.job}/cancel`, { token: A })).status, 200);
  assert.equal((await call('GET', `/api/weddings/${w2}/jobs/${r.body.job}`, { token: A })).body.job.state, 'canceled');
});

test('월 무제한: 결제하면 30일 동안 결혼식마다 402 없이 내보내기, 남은 체험은 그대로', async () => {
  let r = await call('POST', '/api/auth/signup', { json: { email: 'sub@example.com', password: 'password321', agree: true } });
  const S = r.body.token;
  const mk = async (title) => {
    const w = (await call('POST', '/api/weddings', { token: S, json: { title } })).body.wedding.id;
    await call('PUT', `/api/weddings/${w}/files/a.jpg`, { token: S, raw: jpg });
    finishJob((await call('POST', `/api/weddings/${w}/analyze`, { token: S })).body.job, {});
    await call('POST', `/api/weddings/${w}/learn`, { token: S });
    return w;
  };
  const w1 = await mk('구독 1');
  r = await call('GET', `/api/weddings/${w1}`, { token: S });
  assert.equal(r.body.sub_krw, 39000); assert.equal(r.body.sub_until, null);
  assert.equal((await call('POST', `/api/weddings/${w1}/pay/dev`, { token: S, json: { plan: 'month' } })).body.plan, 'month');
  const me = (await call('GET', '/api/me', { token: S })).body.user;
  assert.ok(me.sub_until > new Date(Date.now() + 29 * 86400e3).toISOString());
  assert.equal(app.ctx.db.app.get('SELECT amount FROM payments WHERE user_id=? ORDER BY created_at DESC', me.id).amount, 39000);
  assert.equal(app.ctx.db.app.get('SELECT paid_via FROM weddings WHERE id=?', w1).paid_via, 'subscription');
  const w2 = await mk('구독 2');
  r = await call('POST', `/api/weddings/${w2}/export`, { token: S, json: {} });
  assert.equal(r.status, 202);
  assert.equal(app.ctx.db.app.get('SELECT paid_via FROM weddings WHERE id=?', w2).paid_via, 'subscription');
  assert.equal((await call('GET', '/api/me', { token: S })).body.user.free_weddings_left, 1);           // 무료 1건은 남음
  // 기간이 지나면 다시 결제 필요
  app.ctx.db.app.run("UPDATE users SET sub_until='2000-01-01T00:00:00+00:00' WHERE id=?", me.id);
  app.ctx.db.app.run('UPDATE users SET free_weddings_left=0 WHERE id=?', me.id);
  const w3 = await mk('구독 3');
  r = await call('POST', `/api/weddings/${w3}/export`, { token: S, json: {} });
  assert.equal(r.status, 402); assert.equal(r.body.sub_krw, 39000);
  assert.equal((await call('GET', '/api/me', { token: S })).body.user.sub_until, null);
});

test('신랑·신부 링크: PIN → 사진 보기·받기·하트·메모 → 작가 화면에 목록', async () => {
  let r = await call('POST', '/api/weddings', { token: A, json: { title: '링크 결혼식' } });
  const w = r.body.wedding.id;
  await call('PUT', `/api/weddings/${w}/files/a.jpg`, { token: A, raw: jpg });
  finishJob((await call('POST', `/api/weddings/${w}/analyze`, { token: A })).body.job, {});
  await call('POST', `/api/weddings/${w}/learn`, { token: A });
  await call('POST', `/api/weddings/${w}/pay/dev`, { token: A });
  assert.equal((await call('POST', `/api/weddings/${w}/share`, { token: A })).status, 409);           // 내보내기 전
  const ex = (await call('POST', `/api/weddings/${w}/export`, { token: A, json: {} })).body.job;
  const prefix = `results/${w}/${ex}/`;
  for (const d of ['full', 'thumbs']) {
    fs.mkdirSync(path.join(tmp, 'storage', prefix, d), { recursive: true });
    for (const n of ['IMG_1.jpg', 'IMG_2.jpg']) fs.writeFileSync(path.join(tmp, 'storage', prefix, d, n), `${d}-${n}`);
  }
  fs.writeFileSync(path.join(tmp, 'storage', `results/${w}/${ex}.zip`), 'PK-g');
  finishJob(ex, { key: `results/${w}/${ex}.zip`, photos: 2, gallery: { prefix, names: ['IMG_1.jpg', 'IMG_2.jpg'] } });
  // 화면 폴링에는 이름 목록 대신 장수만
  assert.deepEqual((await call('GET', `/api/weddings/${w}/jobs/${ex}`, { token: A })).body.job.result.gallery, { prefix, count: 2 });
  assert.equal((await call('POST', `/api/weddings/${w}/share`, { token: B })).status, 404);           // 남의 결혼식
  r = await call('POST', `/api/weddings/${w}/share`, { token: A });
  assert.equal(r.status, 201);
  const { url, pin } = r.body.share;
  assert.match(pin, /^\d{4}$/);
  const token = url.split('/g/')[1];
  assert.match(url, /^http:\/\/web\.test\/g\/g[a-z2-7]{20}$/);
  assert.equal((await call('GET', `/api/g/${token}`)).status, 401);                                    // PIN 전
  const wrong = pin === '0000' ? '1111' : '0000';
  assert.equal((await call('POST', `/api/g/${token}/unlock`, { json: { pin: wrong } })).status, 401);
  r = await call('POST', `/api/g/${token}/unlock`, { json: { pin } });
  assert.equal(r.status, 200);
  const ck = r.headers.get('set-cookie');
  assert.match(ck, new RegExp(`Path=/api/g/${token}`));
  const C = { Cookie: ck.split(';')[0] };
  r = await call('GET', `/api/g/${token}`, { headers: C });
  assert.equal(r.status, 200); assert.equal(r.body.title, '링크 결혼식'); assert.equal(r.body.photos.length, 2);
  assert.equal(r.body.photographer, null);
  assert.equal((await call('GET', `/api/g/${token}/photo/IMG_1.jpg`, { headers: C })).body.toString(), 'thumbs-IMG_1.jpg');
  r = await call('GET', `/api/g/${token}/photo/IMG_1.jpg?size=full&download=1`, { headers: C });
  assert.equal(r.body.toString(), 'full-IMG_1.jpg'); assert.match(r.headers.get('content-disposition'), /attachment/);
  assert.equal((await call('GET', `/api/g/${token}/photo/..%2F..%2Fx.jpg`, { headers: C })).status, 404);
  assert.equal((await call('GET', `/api/g/${token}/zip`, { headers: C })).body.toString(), 'PK-g');
  assert.equal((await call('PUT', `/api/g/${token}/picks/IMG_2.jpg`, { headers: C, json: { picked: true } })).body.picked, true);
  r = await call('PUT', `/api/g/${token}/picks/IMG_2.jpg`, { headers: C, json: { note: '  얼굴 조금 밝게  ' } });
  assert.deepEqual(r.body, { name: 'IMG_2.jpg', picked: true, note: '얼굴 조금 밝게' });               // 메모만 바꿔도 하트는 그대로
  assert.equal((await call('PUT', `/api/g/${token}/picks/NOPE.jpg`, { headers: C, json: { picked: true } })).status, 404);
  r = await call('GET', `/api/weddings/${w}/share`, { token: A });
  assert.equal(r.body.share.pin, pin); assert.equal(r.body.ready, true);
  assert.deepEqual(r.body.picks.map((p) => [p.name, p.picked, p.note]), [['IMG_2.jpg', true, '얼굴 조금 밝게']]);
  // 링크를 다시 만들면 예전 주소·쿠키는 막히고, 고른 것은 남음
  const again = (await call('POST', `/api/weddings/${w}/share`, { token: A })).body.share;
  assert.notEqual(again.url, url);
  assert.equal((await call('GET', `/api/g/${token}`, { headers: C })).status, 404);
  assert.equal((await call('GET', `/api/weddings/${w}/share`, { token: A })).body.picks.length, 1);
  // 작업 기록(배울 점 5): 실제 일어난 일만
  r = await call('GET', '/api/me/history', { token: A });
  const h = r.body.weddings.find((x) => x.id === w);
  assert.equal(h.exports, 1); assert.equal(h.exported_photos, 2); assert.equal(h.couple_picks, 1);
  assert.equal(r.body.ref_style.wedding, wid);
  // 링크 끄기 → 결혼식 삭제 → 고른 것도 지워짐
  assert.equal((await call('DELETE', `/api/weddings/${w}/share`, { token: A })).status, 200);
  assert.equal((await call('GET', `/api/weddings/${w}/share`, { token: A })).body.share, null);
  await call('DELETE', `/api/weddings/${w}`, { token: A });
  assert.equal(app.ctx.db.app.get('SELECT COUNT(*) AS n FROM share_picks WHERE wedding_id=?', w).n, 0);
});

// 2026-12-08 셀렉: 갤러리(IMG_1~3)가 있는 결혼식 하나 만들기
async function galleryWedding(title, names = ['IMG_1.jpg', 'IMG_2.jpg', 'IMG_3.jpg']) {
  const w = (await call('POST', '/api/weddings', { token: A, json: { title } })).body.wedding.id;
  await call('PUT', `/api/weddings/${w}/files/a.jpg`, { token: A, raw: jpg });
  finishJob((await call('POST', `/api/weddings/${w}/analyze`, { token: A })).body.job, {});
  await call('POST', `/api/weddings/${w}/learn`, { token: A });
  await call('POST', `/api/weddings/${w}/pay/dev`, { token: A });
  const ex = await galleryExportJob(w, names);
  return { w, ex };
}
async function galleryExportJob(w, names) {
  const ex = (await call('POST', `/api/weddings/${w}/export`, { token: A, json: {} })).body.job;
  const prefix = `results/${w}/${ex}/`;
  for (const d of ['full', 'thumbs']) {
    fs.mkdirSync(path.join(tmp, 'storage', prefix, d), { recursive: true });
    for (const n of names) fs.writeFileSync(path.join(tmp, 'storage', prefix, d, n), `${d}-${n}`);
  }
  finishJob(ex, { key: `results/${w}/${ex}.zip`, photos: names.length, gallery: { prefix, names } });
  return ex;
}
async function openLink(w, body) {
  const r = await call('POST', `/api/weddings/${w}/share`, { token: A, json: body });
  const token = r.body.share.url.split('/g/')[1];
  const ck = (await call('POST', `/api/g/${token}/unlock`, { json: { pin: r.body.share.pin } })).headers.get('set-cookie');
  return { token, C: { Cookie: ck.split(';')[0] } };
}

// 2026-12-09 작가 현황 페이지: 보냄 → 열어 봄 → 고르는 중 → 다 골랐어요, 목록 줄에도
// 2026-12-09 대표님: 작가가 스튜디오 이름·연락처·이메일을 적고, 원하면 신랑·신부 페이지에 보이기
test('작가 정보: 계정에 저장, 보이기를 켜면 신랑·신부 페이지에', async () => {
  const { w } = await galleryWedding('작가 정보 결혼식');
  const { token, C } = await openLink(w);
  assert.equal((await call('GET', `/api/g/${token}`, { headers: C })).body.studio, null);              // 적기 전
  let r = await call('PUT', '/api/me/prefs', { token: A, json: { studio: { name: '  봄날 스튜디오 ', phone: '010-1234-5678', email: 'hello@studio.test', show: true } } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.prefs.studio, { name: '봄날 스튜디오', phone: '010-1234-5678', email: 'hello@studio.test', show: true });
  assert.deepEqual((await call('GET', `/api/g/${token}`, { headers: C })).body.studio, { name: '봄날 스튜디오', phone: '010-1234-5678', email: 'hello@studio.test' });
  // 빈 칸은 빼고 보임
  await call('PUT', '/api/me/prefs', { token: A, json: { studio: { name: '봄날 스튜디오', phone: '', email: '', show: true } } });
  assert.deepEqual((await call('GET', `/api/g/${token}`, { headers: C })).body.studio, { name: '봄날 스튜디오', phone: null, email: null });
  // 보이기를 끄면 저장은 남고 신랑·신부에게는 안 보임
  r = await call('PUT', '/api/me/prefs', { token: A, json: { studio: { name: '봄날 스튜디오', phone: '010-1234-5678', email: '', show: false } } });
  assert.equal(r.body.prefs.studio.phone, '010-1234-5678');
  assert.equal((await call('GET', `/api/g/${token}`, { headers: C })).body.studio, null);
  // 다 비우면 켜 있어도 안 보임
  await call('PUT', '/api/me/prefs', { token: A, json: { studio: { name: '', phone: '', email: '', show: true } } });
  assert.equal((await call('GET', `/api/g/${token}`, { headers: C })).body.studio, null);
  // 형식 검사
  for (const bad of [{ email: 'not-an-email' }, { phone: '전화<script>' }, { name: 'x'.repeat(41) }, { show: 'yes' }]) {
    assert.equal((await call('PUT', '/api/me/prefs', { token: A, json: { studio: { name: '', phone: '', email: '', show: true, ...bad } } })).status, 400, JSON.stringify(bad));
  }
  await call('PUT', '/api/me/prefs', { token: A, json: { studio: null } });
});

test('작가 현황: 링크를 연 시각·마지막 하트 시각, 목록 줄에 고른 장수', async () => {
  const { w } = await galleryWedding('현황 결혼식');
  const row = async () => (await call('GET', '/api/weddings', { token: A })).body.weddings.find((x) => x.id === w);
  let s = (await call('POST', `/api/weddings/${w}/share`, { token: A })).body.share;
  let r = await call('GET', `/api/weddings/${w}/share`, { token: A });
  assert.deepEqual([r.body.opened_at, r.body.seen_at, r.body.last_pick_at], [null, null, null]);       // 보내기만 함
  assert.deepEqual((({ share_open, share_opened_at, share_picked, share_limit }) => ({ share_open, share_opened_at, share_picked, share_limit }))(await row()),
    { share_open: true, share_opened_at: null, share_picked: 0, share_limit: 3 });
  // 비밀번호가 틀리면 연 것으로 치지 않음
  const token = s.url.split('/g/')[1];
  await call('POST', `/api/g/${token}/unlock`, { json: { pin: s.pin === '0000' ? '1111' : '0000' } });
  assert.equal((await call('GET', `/api/weddings/${w}/share`, { token: A })).body.opened_at, null);
  const ck = (await call('POST', `/api/g/${token}/unlock`, { json: { pin: s.pin } })).headers.get('set-cookie');
  const C = { Cookie: ck.split(';')[0] };
  r = await call('GET', `/api/weddings/${w}/share`, { token: A });
  assert.ok(r.body.opened_at && r.body.seen_at); assert.equal(r.body.last_pick_at, null);
  assert.ok((await row()).share_opened_at);
  await call('PUT', `/api/g/${token}/picks/IMG_2.jpg`, { headers: C, json: { picked: true } });
  r = await call('GET', `/api/weddings/${w}/share`, { token: A });
  assert.ok(r.body.last_pick_at);
  assert.equal((await row()).share_picked, 1);
  // 새 링크로 바꾸면 아직 안 연 링크
  s = (await call('POST', `/api/weddings/${w}/share`, { token: A })).body.share;
  r = await call('GET', `/api/weddings/${w}/share`, { token: A });
  assert.deepEqual([r.body.opened_at, r.body.seen_at], [null, null]);
  assert.equal((await row()).share_picked, 1);                                                          // 고른 것은 그대로
  // 링크를 끄면 목록 줄에서 링크 정보가 빠짐
  await call('DELETE', `/api/weddings/${w}/share`, { token: A });
  assert.equal((await row()).share_open, false);
});

test('셀렉: 장수 제한 → 다 골랐어요 → 잠김 → 다시 열기', async () => {
  const { w } = await galleryWedding('셀렉 결혼식');
  const { token, C } = await openLink(w, { limit: 2 });
  const heart = (n, picked = true) => call('PUT', `/api/g/${token}/picks/${n}`, { headers: C, json: { picked } });
  let r = await call('GET', `/api/weddings/${w}/share`, { token: A });
  assert.equal(r.body.limit, 2); assert.equal(r.body.submitted_at, null); assert.equal(r.body.picked, 0);
  r = await call('GET', `/api/g/${token}`, { headers: C });
  assert.equal(r.body.limit, 2); assert.equal(r.body.picked, 0); assert.equal(r.body.submitted_at, null);
  assert.equal((await heart('IMG_1.jpg')).status, 200);
  assert.equal((await heart('IMG_2.jpg')).status, 200);
  r = await heart('IMG_3.jpg');
  assert.equal(r.status, 409); assert.equal(r.body.error, '2장까지 고를 수 있어요. 다른 사진의 하트를 빼고 골라 주세요');
  assert.equal((await call('PUT', `/api/g/${token}/picks/IMG_3.jpg`, { headers: C, json: { note: '배경 어두워요' } })).status, 200);   // 메모만은 장수 검사 안 함
  // 고를 장수 바꾸기
  r = await call('PATCH', `/api/weddings/${w}/share`, { token: A, json: { limit: 1 } });
  assert.equal(r.status, 409); assert.equal(r.body.error, '이미 2장을 골랐어요');
  r = await call('PATCH', `/api/weddings/${w}/share`, { token: A, json: { limit: 4 } });
  assert.equal(r.status, 400); assert.equal(r.body.error, '링크에 있는 사진은 3장이에요');
  assert.equal((await call('PATCH', `/api/weddings/${w}/share`, { token: A, json: { limit: 0 } })).status, 400);
  assert.equal((await call('PATCH', `/api/weddings/${w}/share`, { token: A, json: { limit: 2.5 } })).status, 400);
  assert.equal((await call('PATCH', `/api/weddings/${w}/share`, { token: B, json: { limit: 3 } })).status, 404);
  assert.equal((await call('PATCH', `/api/weddings/${w}/share`, { token: A, json: { limit: 3 } })).status, 200);
  // 하트 0장이면 보낼 수 없음
  const other = await galleryWedding('하트 없는 결혼식');
  const o = await openLink(other.w);
  r = await call('POST', `/api/g/${o.token}/submit`, { headers: o.C });
  assert.equal(r.status, 400); assert.equal(r.body.error, '먼저 마음에 드는 사진에 하트를 눌러 주세요');
  assert.equal((await call('GET', `/api/weddings/${other.w}/share`, { token: A })).body.limit, 3);     // 새 링크 기본 30장, 사진이 더 적으면 사진 수까지
  // 다 골랐어요 → 잠김
  assert.equal((await call('POST', `/api/g/${token}/submit`)).status, 401);                            // PIN 전
  assert.equal((await call('POST', `/api/g/${token}/submit`, { headers: C })).status, 200);
  const sent = (await call('GET', `/api/g/${token}`, { headers: C })).body.submitted_at;
  assert.ok(sent);
  assert.equal((await call('POST', `/api/g/${token}/submit`, { headers: C })).status, 200);             // 두 번 눌러도 그대로
  assert.equal((await call('GET', `/api/g/${token}`, { headers: C })).body.submitted_at, sent);
  r = await heart('IMG_1.jpg', false);
  assert.equal(r.status, 409); assert.equal(r.body.error, '작가님께 이미 보냈어요. 바꾸려면 작가님께 말씀해 주세요');
  assert.equal((await call('PUT', `/api/g/${token}/picks/IMG_1.jpg`, { headers: C, json: { note: 'x' } })).status, 409);
  r = await call('PATCH', `/api/weddings/${w}/share`, { token: A, json: { limit: 3 } });
  assert.equal(r.status, 409); assert.equal(r.body.error, '셀렉이 끝난 뒤에는 바꿀 수 없어요. 셀렉 다시 열기를 먼저 눌러 주세요');
  // 목록에 셀렉 완료
  r = await call('GET', '/api/weddings', { token: A });
  const row = r.body.weddings.find((x) => x.id === w);
  assert.equal(row.share_submitted_at, sent); assert.equal(row.share_picked, 2);
  assert.equal(r.body.weddings.find((x) => x.id === other.w).share_submitted_at, null);
  // 새 링크로 바꿔도 장수·보낸 기록은 그대로
  const again = await openLink(w);
  r = await call('GET', `/api/weddings/${w}/share`, { token: A });
  assert.equal(r.body.limit, 3); assert.equal(r.body.submitted_at, sent); assert.equal(r.body.picked, 2);
  // 다시 열기 → 다시 고를 수 있음
  assert.equal((await call('POST', `/api/weddings/${w}/share/reopen`, { token: B })).status, 404);
  assert.equal((await call('POST', `/api/weddings/${w}/share/reopen`, { token: A })).status, 200);
  assert.equal((await call('GET', `/api/weddings/${w}/share`, { token: A })).body.submitted_at, null);
  assert.equal((await call('PUT', `/api/g/${again.token}/picks/IMG_1.jpg`, { headers: again.C, json: { picked: false } })).status, 200);
  // 결혼식을 지우면 장수·보낸 기록도 지움
  await call('DELETE', `/api/weddings/${w}`, { token: A });
  const db = app.ctx.db.app.get('SELECT share_limit, share_submitted_at FROM weddings WHERE id=?', w);
  assert.equal(db.share_limit, null); assert.equal(db.share_submitted_at, null);
});

test('셀렉: limit 없는 옛 링크는 제한 없음', async () => {
  const { w } = await galleryWedding('옛 링크 결혼식');
  const { token, C } = await openLink(w, { limit: 1 });
  app.ctx.db.app.run('UPDATE weddings SET share_limit=NULL WHERE id=?', w);
  for (const n of ['IMG_1.jpg', 'IMG_2.jpg', 'IMG_3.jpg']) {
    assert.equal((await call('PUT', `/api/g/${token}/picks/${n}`, { headers: C, json: { picked: true } })).status, 200);
  }
  const r = await call('GET', `/api/g/${token}`, { headers: C });
  assert.equal(r.body.limit, null); assert.equal(r.body.picked, 3);
});

test('셀렉: 갤러리에서 빠진 사진의 하트는 세지 않음', async () => {
  const { w, ex } = await galleryWedding('다시 내보낸 결혼식');
  const { token, C } = await openLink(w, { limit: 3 });
  for (const n of ['IMG_1.jpg', 'IMG_3.jpg']) await call('PUT', `/api/g/${token}/picks/${n}`, { headers: C, json: { picked: true } });
  app.ctx.db.jobs.run("UPDATE jobs SET created_at='2000-01-01T00:00:00+00:00' WHERE id=?", ex);   // 앞의 내보내기를 더 오래된 것으로
  await galleryExportJob(w, ['IMG_1.jpg', 'IMG_2.jpg']);
  let r = await call('GET', `/api/weddings/${w}/share`, { token: A });
  assert.equal(r.body.picked, 1);
  assert.deepEqual(r.body.picks.map((p) => p.name), ['IMG_1.jpg']);
  r = await call('GET', `/api/g/${token}`, { headers: C });
  assert.equal(r.body.picked, 1);
  // 갤러리에 없는 사진 하트가 장수를 막지 않음: 2장 더 고를 수 있음
  assert.equal((await call('PUT', `/api/g/${token}/picks/IMG_2.jpg`, { headers: C, json: { picked: true } })).status, 200);
  assert.equal(app.ctx.db.app.get("SELECT picked FROM share_picks WHERE wedding_id=? AND name='IMG_3.jpg'", w).picked, 1);   // 기록은 남음
});

test('가입 전 체험: 쿠키 하나로 올리기(최대 장수) → 분석 → 구역 기준 자동 → 전후 그림 → 1시간 뒤 삭제', async () => {
  assert.equal((await call('GET', '/api/trial')).status, 404);
  let r = await call('POST', '/api/trial');
  assert.equal(r.status, 201); assert.equal(r.body.trial.max_photos, 2);
  const ck = r.headers.get('set-cookie');
  assert.match(ck, /Path=\/api\/trial/); assert.match(ck, /Max-Age=3600/);
  const C = { Cookie: ck.split(';')[0] };
  const tid = app.ctx.db.app.get('SELECT id FROM trials ORDER BY created_at DESC').id;
  r = await call('POST', '/api/trial/uploads', { headers: C, json: { files: [{ name: 'a.jpg', size: 10 }, { name: 'b.jpg', size: 10 }, { name: 'c.jpg', size: 10 }] } });
  assert.equal(r.status, 400);                                                                          // 장수 초과
  r = await call('POST', '/api/trial/uploads', { headers: C, json: { files: [{ name: 'a.jpg', size: 10 }, { name: 'b.jpg', size: 10 }] } });
  assert.equal(r.body.targets[0].url, 'http://api.test/api/trial/files/a.jpg');
  for (const n of ['a.jpg', 'b.jpg']) assert.equal((await call('PUT', `/api/trial/files/${n}`, { headers: C, raw: jpg })).status, 200);
  assert.equal((await call('PUT', '/api/trial/files/c.jpg', { headers: C, raw: jpg })).status, 400);
  assert.equal((await call('PUT', '/api/trial/files/a.jpg', { raw: jpg })).status, 404);                 // 쿠키 없음
  r = await call('GET', '/api/trial', { headers: C });
  assert.equal(r.body.stage, 'uploading'); assert.equal(r.body.uploaded, 2);
  const job = (await call('POST', '/api/trial/analyze', { headers: C })).body.job;
  assert.equal((await call('GET', '/api/trial', { headers: C })).body.stage, 'analyzing');
  assert.equal((await call('GET', '/api/trial/photos/1/render', { headers: C })).status, 409);
  finishJob(job, { photos: 2, zones: [{ zone: 0, ref: 1 }, { zone: 1, ref: 2 }], warnings: ['색 경고'] });
  engineCalls = [];
  r = await call('GET', '/api/trial', { headers: C });
  assert.equal(r.body.stage, 'ready'); assert.equal(r.body.photos.length, 2); assert.equal(r.body.zones, 2);
  assert.deepEqual(r.body.warnings, ['색 경고']); assert.equal(r.body.nowb, false);
  const refs = engineCalls.filter((c) => c.method === 'PUT' && c.url.startsWith(`/v1/weddings/${tid}/zones/`));
  assert.deepEqual(refs.map((c) => [c.url, JSON.parse(c.body)]), [[`/v1/weddings/${tid}/zones/0/reference`, { auto: true }], [`/v1/weddings/${tid}/zones/1/reference`, { auto: true }]]);
  await call('GET', '/api/trial', { headers: C });
  assert.equal(engineCalls.filter((c) => c.method === 'PUT').length, 2);                               // 기준 컷은 한 번만
  r = await call('GET', '/api/trial/photos/2/render?mode=after&edge=99999', { headers: C });
  assert.equal(r.headers.get('content-type'), 'image/jpeg');
  assert.match(engineCalls.at(-1).url, /render\?mode=zone&edge=1600$/);
  await call('GET', '/api/trial/photos/2/render?mode=before', { headers: C });
  assert.match(engineCalls.at(-1).url, /mode=before/);
  // 시간이 지나면 지우기 작업
  app.ctx.db.app.run("UPDATE trials SET delete_at='2000-01-01T00:00:00+00:00' WHERE id=?", tid);
  const { sweepTrials } = await import('../src/trial.js');
  assert.equal(sweepTrials(app.ctx), 1);
  assert.ok(app.ctx.db.jobs.get("SELECT 1 FROM jobs WHERE wedding_id=? AND kind='delete'", tid));
  assert.equal((await call('GET', '/api/trial', { headers: C })).status, 404);
  // 동시에 살아 있는 체험 수 제한(3)
  for (let i = 0; i < 3; i++) assert.equal((await call('POST', '/api/trial')).status, 201);
  assert.equal((await call('POST', '/api/trial')).status, 503);                                        // 4번째 동시 체험
  assert.equal((await call('POST', '/api/trial')).status, 429);                                        // 한 접속 1시간 5번
});

test('삭제·14일 자동 삭제', async () => {
  let r = await call('POST', '/api/weddings', { token: B, json: { title: '오래된' } });
  const old = r.body.wedding.id;
  app.ctx.db.app.run("UPDATE weddings SET delete_at='2000-01-01T00:00:00+00:00' WHERE id=?", old);
  const { sweepExpired } = await import('../src/weddings.js');
  assert.equal(sweepExpired(app.ctx), 1);
  assert.equal(app.ctx.db.jobs.get("SELECT kind FROM jobs WHERE wedding_id=?", old).kind, 'delete');
  assert.equal((await call('GET', `/api/weddings/${old}`, { token: B })).status, 404);
  r = await call('DELETE', `/api/weddings/${wid}`, { token: A });
  assert.equal(r.status, 202);
  assert.equal((await call('GET', '/api/weddings', { token: A })).body.weddings.some((w) => w.id === wid), false);
});

test('구글 로그인 흐름(가짜 구글): state 확인 → 계정 만들기 → 다시 로그인하면 같은 계정', async () => {
  let r = await call('GET', '/api/auth/google/start', { redirect: 'manual' });
  assert.equal(r.status, 302);
  const loc = new URL(r.headers.get('location'));
  const state = loc.searchParams.get('state');
  assert.equal(loc.searchParams.get('redirect_uri'), 'http://api.test/api/auth/google/callback');
  const stateCookie = r.headers.get('set-cookie').split(';')[0];
  r = await call('GET', `/api/auth/google/callback?code=good&state=WRONG`, { redirect: 'manual', headers: { Cookie: stateCookie } });
  assert.match(r.headers.get('location'), /^http:\/\/web\.test\/login\?error=/);
  r = await call('GET', `/api/auth/google/callback?code=good&state=${state}`, { redirect: 'manual', headers: { Cookie: stateCookie } });
  assert.equal(r.headers.get('location'), 'http://web.test/weddings');   // 로그인 뒤 결혼식 목록(2026-12-08 메인 페이지)
  const sess = r.headers.getSetCookie().find((c) => c.startsWith('ws_session='));
  assert.ok(sess);
  const me1 = await call('GET', '/api/me', { headers: { Cookie: sess.split(';')[0] } });
  assert.equal(me1.body.user.email, 'oauth@example.com');
  // 두 번째 로그인 → 같은 사용자
  r = await call('GET', '/api/auth/google/start', { redirect: 'manual' });
  const st2 = new URL(r.headers.get('location')).searchParams.get('state');
  r = await call('GET', `/api/auth/google/callback?code=good&state=${st2}`, { redirect: 'manual', headers: { Cookie: r.headers.get('set-cookie').split(';')[0] } });
  const me2 = await call('GET', '/api/me', { headers: { Cookie: r.headers.getSetCookie().find((c) => c.startsWith('ws_session=')).split(';')[0] } });
  assert.equal(me2.body.user.id, me1.body.user.id);
  assert.equal((await call('GET', '/api/auth/kakao/start', { redirect: 'manual' })).status, 503);    // 카카오 키 없음
});

test('작가 설정(필터 조정값)은 계정마다 따로 저장', async () => {
  let r = await call('GET', '/api/me/prefs', { token: A });
  assert.equal(r.status, 200); assert.deepEqual({ look: r.body.prefs.look, lookAdj: r.body.prefs.lookAdj }, { look: null, lookAdj: {} });
  r = await call('PUT', '/api/me/prefs', { token: A, json: { look: 'clear_morning', lookAdj: { clear_morning: { strength: 0.8, adjust: { fade: 12, glow: 15 } } } } });
  assert.equal(r.status, 200);
  r = await call('PUT', '/api/me/prefs', { token: A, json: { look: 'spring_film' } });                 // 일부만 바꿔도 나머지는 그대로
  assert.equal(r.body.prefs.look, 'spring_film'); assert.equal(r.body.prefs.lookAdj.clear_morning.adjust.fade, 12);
  r = await call('GET', '/api/me/prefs', { token: B });
  assert.deepEqual(r.body.prefs, { look: null, lookAdj: {} });                                          // 다른 작가에게는 안 보임
  assert.equal((await call('PUT', '/api/me/prefs', { token: A, json: { lookAdj: { x: { strength: 9, adjust: {} } } } })).status, 400);
  assert.equal((await call('PUT', '/api/me/prefs', { token: A, json: { look: '<script>' } })).status, 400);
  assert.equal((await call('GET', '/api/me/prefs')).status, 401);
});

test('계정 탈퇴: 비밀번호 확인 → 결혼식 삭제 작업 → 로그인 불가 → 같은 이메일로 다시 가입 가능', async () => {
  let r = await call('POST', '/api/auth/signup', { json: { email: 'bye@example.com', password: 'password789', agree: true } });
  const T = r.body.token;
  r = await call('POST', '/api/weddings', { token: T, json: { title: '지울 결혼식' } });
  const w = r.body.wedding.id;
  assert.equal((await call('DELETE', '/api/me', { token: T, json: { password: 'wrong-pass' } })).status, 401);
  r = await call('DELETE', '/api/me', { token: T, json: { password: 'password789' } });
  assert.equal(r.status, 200); assert.equal(r.body.weddings_deleted, 1);
  assert.ok(app.ctx.db.jobs.get("SELECT 1 FROM jobs WHERE wedding_id=? AND kind='delete'", w));
  assert.equal((await call('GET', '/api/me', { token: T })).status, 401);                       // 세션 끊김
  assert.equal((await call('POST', '/api/auth/login', { json: { email: 'bye@example.com', password: 'password789' } })).status, 401);
  const row = app.ctx.db.app.get("SELECT email, password_hash, deleted_at FROM users WHERE id=(SELECT user_id FROM weddings WHERE id=?)", w);
  assert.equal(row.email, null); assert.equal(row.password_hash, null); assert.ok(row.deleted_at);
  assert.equal((await call('POST', '/api/auth/signup', { json: { email: 'bye@example.com', password: 'password789', agree: true } })).status, 201);
});

// 2026-12-08 결정: 링크는 만든 날부터 30일, 30일씩 늘려 최대 오늘부터 90일, 다 고르면 14일 뒤 닫힘.
// 결혼식 보관 기간(14일)이 먼저 끝나면 원본·ZIP만 지우고(trim) 링크는 기간까지 열어 둠.
test('셀렉 링크 기간: 30일 → 늘리기(최대 90일) → 다 고르면 14일 → 보관 기간이 지나도 링크만 남김', async () => {
  const days = (iso) => Math.round((Date.parse(iso) - Date.now()) / 86400e3);
  const { w } = await galleryWedding('링크 기간 결혼식');
  const { token, C } = await openLink(w, { limit: 2 });
  let r = await call('GET', `/api/weddings/${w}/share`, { token: A });
  assert.equal(days(r.body.until), 30); assert.equal(r.body.can_extend, true); assert.equal(days(r.body.zip_until), 14);
  assert.equal(days((await call('GET', `/api/g/${token}`, { headers: C })).body.until), 30);
  assert.equal((await call('POST', `/api/weddings/${w}/share/extend`, { token: B })).status, 404);
  r = await call('POST', `/api/weddings/${w}/share/extend`, { token: A });
  assert.equal(days(r.body.until), 60); assert.equal(r.body.can_extend, true);
  r = await call('POST', `/api/weddings/${w}/share/extend`, { token: A });
  assert.equal(days(r.body.until), 90); assert.equal(r.body.can_extend, false);
  r = await call('POST', `/api/weddings/${w}/share/extend`, { token: A });
  assert.equal(days(r.body.until), 90);                                                                  // 90일을 넘지 않음
  // 새 링크로 바꿔도 기간은 그대로
  const again = await openLink(w);
  assert.equal(days((await call('GET', `/api/weddings/${w}/share`, { token: A })).body.until), 90);
  // 다 고르면 14일
  await call('PUT', `/api/g/${again.token}/picks/IMG_1.jpg`, { headers: again.C, json: { picked: true } });
  assert.equal((await call('POST', `/api/g/${again.token}/submit`, { headers: again.C })).status, 200);
  assert.equal(days((await call('GET', `/api/weddings/${w}/share`, { token: A })).body.until), 14);
  // 다시 열면 최소 14일
  r = await call('POST', `/api/weddings/${w}/share/reopen`, { token: A });
  assert.equal(days(r.body.until), 14);
  // 결혼식 보관 기간이 지남 → 링크가 열려 있으니 원본·ZIP만 지움(trim), 링크는 그대로
  const db = app.ctx.db;
  db.app.run("UPDATE weddings SET delete_at='2000-01-01T00:00:00+00:00' WHERE id=?", w);
  sweepExpired(app.ctx);
  const row = db.app.get('SELECT deleted_at, work_deleted_at FROM weddings WHERE id=?', w);
  assert.equal(row.deleted_at, null); assert.ok(row.work_deleted_at);
  assert.ok(db.jobs.get("SELECT 1 FROM jobs WHERE wedding_id=? AND kind='trim'", w));
  assert.equal((await call('GET', `/api/g/${again.token}`, { headers: again.C })).status, 200);
  r = await call('GET', `/api/g/${again.token}/zip`, { headers: again.C });
  assert.equal(r.status, 410); assert.equal(r.body.error, '전체 받기 기간이 지났어요. 사진을 열어 한 장씩 받을 수 있어요');
  assert.equal((await call('GET', `/api/g/${again.token}`, { headers: again.C })).body.zip_until, null);
  assert.equal((await call('GET', `/api/weddings/${w}`, { token: A })).body.wedding.stage, 'link_only');
  sweepExpired(app.ctx);                                                                                 // 두 번 돌려도 그대로
  assert.equal(db.app.get('SELECT deleted_at FROM weddings WHERE id=?', w).deleted_at, null);
  // 링크 기간이 끝나면 나머지도 지움
  db.app.run("UPDATE weddings SET share_until='2000-01-01T00:00:00+00:00' WHERE id=?", w);
  assert.equal((await call('GET', `/api/g/${again.token}`, { headers: again.C })).status, 404);
  sweepExpired(app.ctx);
  assert.ok(db.app.get('SELECT deleted_at FROM weddings WHERE id=?', w).deleted_at);
  assert.ok(db.jobs.get("SELECT 1 FROM jobs WHERE wedding_id=? AND kind='delete'", w));
  assert.equal(db.app.get('SELECT COUNT(*) AS n FROM share_picks WHERE wedding_id=?', w).n, 0);
  // 링크가 없는 결혼식은 예전처럼 14일에 바로 지움
  const plain = (await call('POST', '/api/weddings', { token: A, json: { title: '링크 없는 결혼식' } })).body.wedding.id;
  db.app.run("UPDATE weddings SET delete_at='2000-01-01T00:00:00+00:00' WHERE id=?", plain);
  sweepExpired(app.ctx);
  assert.ok(db.app.get('SELECT deleted_at FROM weddings WHERE id=?', plain).deleted_at);
});
