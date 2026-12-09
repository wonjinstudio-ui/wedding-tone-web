// 계정: 이메일+비밀번호, 구글·카카오 로그인(OAuth 2.0 인가 코드 방식), 세션.
// 비밀번호는 scrypt(솔트 16바이트)로만 저장. 세션 토큰은 무작위 32바이트, DB에는 sha256만.
import crypto from 'node:crypto';
import { HttpError, readJson, parseCookies, cookie, rateLimiter, send } from './http.js';
import { newId, now, isoAfter } from './db.js';
import { inviteOpen, takeInvite, takeReset, normInvite } from './beta.js';

const SESSION_COOKIE = 'ws_session';
const STATE_COOKIE = 'ws_oauth_state';
const loginLimit = rateLimiter(10, 60_000);
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(pw, salt, 32, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${h.toString('base64')}`;
}

export function checkPassword(pw, stored) {
  if (!stored || !stored.startsWith('scrypt$')) return false;
  const [, s, h] = stored.split('$');
  const got = crypto.scryptSync(pw, Buffer.from(s, 'base64'), 32, { N: 16384, r: 8, p: 1 });
  const want = Buffer.from(h, 'base64');
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;

function publicUser(u) {
  return { id: u.id, email: u.email, name: u.name, free_weddings_left: u.free_weddings_left, created_at: u.created_at, has_password: !!u.password_hash,
    sub_until: u.sub_until && u.sub_until > now() ? u.sub_until : null };
}

function createUser(ctx, { email, passwordHash = null, name = null }) {
  const id = newId('u');
  // 약관·처리방침 동의: 이메일 가입은 체크(필수), 구글·카카오는 버튼 아래 '계속하면 동의' 안내를 보고 누른 것으로 기록
  ctx.db.app.run('INSERT INTO users (id, email, password_hash, name, free_weddings_left, created_at, terms_version, terms_agreed_at) VALUES (?,?,?,?,?,?,?,?)',
    id, email, passwordHash, name, ctx.cfg.freeWeddings, now(), ctx.cfg.termsVersion || '2026-11-trial', now());
  return ctx.db.app.get('SELECT * FROM users WHERE id=?', id);
}

function startSession(ctx, res, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  ctx.db.app.run('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?,?,?,?)',
    sha256(token), userId, now(), isoAfter(ctx.cfg.sessionDays));
  res.setHeader('Set-Cookie', cookie(SESSION_COOKIE, token, { maxAge: ctx.cfg.sessionDays * 86400, secure: ctx.cfg.prod }));
  return token;
}

// 요청한 사람(쿠키 또는 Authorization: Bearer). 없으면 null.
export function currentUser(ctx, req) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : parseCookies(req)[SESSION_COOKIE];
  if (!token) return null;
  const s = ctx.db.app.get('SELECT * FROM sessions WHERE token_hash=?', sha256(token));
  if (!s || s.expires_at < now()) return null;
  return ctx.db.app.get('SELECT * FROM users WHERE id=?', s.user_id) || null;
}

export function requireUser(ctx, req) {
  const u = currentUser(ctx, req);
  if (!u) throw new HttpError(401, '로그인이 필요해요');
  return u;
}

/** 접속한 사람의 IP. 서버 앞에 Caddy(HTTPS)를 두면 모든 접속이 127.0.0.1로 보이므로, TRUST_PROXY=1이면 앞단이 붙인 X-Forwarded-For의 첫 주소를 씀 */
export function clientIp(ctx, req) {
  if (ctx.cfg.trustProxy) {
    const f = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (f) return f;
  }
  return req.socket.remoteAddress || '';
}

// ---------- 베타 초대(2026-12-09) ----------
const INVITE_NONE = '베타 기간에는 초대받은 작가님만 가입할 수 있어요';
const INVITE_USED = '초대 코드가 맞지 않거나 이미 쓰였어요';
/** INVITE_ONLY일 때 새 계정에 쓸 코드(정리한 값). 없거나 못 쓰는 코드면 403. 초대 전용이 아니면 null */
function needInvite(ctx, raw) {
  if (!ctx.cfg.inviteOnly) return null;
  const c = normInvite(raw);
  if (!c) throw new HttpError(403, INVITE_NONE, { code: 'invite' });
  if (!inviteOpen(ctx.db, c)) throw new HttpError(403, INVITE_USED, { code: 'invite' });
  return c;
}

/** 로그인 화면이 미리 알아야 할 것: 초대 칸을 보일지, 설정 안 된 카카오·구글 버튼을 숨길지 */
function options(ctx, req, res) {
  send(res, 200, { invite_only: !!ctx.cfg.inviteOnly, google: !!ctx.cfg.google, kakao: !!ctx.cfg.kakao });
}

/** 운영자가 만든 링크(scripts/admin.mjs reset)로 새 비밀번호 정하기. 기존 로그인은 모두 끊고 새로 로그인 */
async function resetPassword(ctx, req, res) {
  const b = await readJson(req);
  const pw = String(b.password || '');
  loginLimit('reset:' + clientIp(ctx, req));
  if (pw.length < 8 || pw.length > 200) throw new HttpError(400, '비밀번호는 8자 이상이어야 해요');
  const userId = takeReset(ctx.db, b.token);
  if (!userId) throw new HttpError(400, '링크가 만료됐거나 이미 썼어요. 새 링크를 요청해 주세요');
  ctx.db.app.run('UPDATE users SET password_hash=? WHERE id=?', hashPassword(pw), userId);
  ctx.db.app.run('DELETE FROM sessions WHERE user_id=?', userId);
  const token = startSession(ctx, res, userId);
  send(res, 200, { user: publicUser(ctx.db.app.get('SELECT * FROM users WHERE id=?', userId)), token });
}

// ---------- 이메일 ----------
async function signup(ctx, req, res) {
  const b = await readJson(req);
  const email = String(b.email || '').trim().toLowerCase();
  const pw = String(b.password || '');
  if (!EMAIL.test(email)) throw new HttpError(400, '이메일 형식이 아니에요');
  if (pw.length < 8 || pw.length > 200) throw new HttpError(400, '비밀번호는 8자 이상이어야 해요');
  if (b.agree !== true) throw new HttpError(400, '이용 약관과 개인정보 처리방침에 동의해 주세요');
  loginLimit('signup:' + clientIp(ctx, req));
  if (ctx.db.app.get('SELECT 1 FROM users WHERE email=?', email)) throw new HttpError(409, '이미 가입된 이메일이에요');
  const invite = needInvite(ctx, b.invite);
  const passwordHash = hashPassword(pw);
  const u = ctx.db.app.tx(() => {
    const nu = createUser(ctx, { email, passwordHash, name: b.name ? String(b.name).slice(0, 60) : null });
    if (invite && !takeInvite(ctx.db, invite, nu.id)) throw new HttpError(403, INVITE_USED, { code: 'invite' });
    return nu;
  });
  const token = startSession(ctx, res, u.id);
  send(res, 201, { user: publicUser(u), token });
}

async function login(ctx, req, res) {
  const b = await readJson(req);
  const email = String(b.email || '').trim().toLowerCase();
  loginLimit('login:' + email);
  loginLimit('ip:' + clientIp(ctx, req));
  const u = ctx.db.app.get('SELECT * FROM users WHERE email=? AND deleted_at IS NULL', email);
  if (!u || !checkPassword(String(b.password || ''), u.password_hash)) throw new HttpError(401, '이메일 또는 비밀번호가 맞지 않아요');
  const token = startSession(ctx, res, u.id);
  send(res, 200, { user: publicUser(u), token });
}

function logout(ctx, req, res) {
  const token = parseCookies(req)[SESSION_COOKIE] || (req.headers.authorization || '').replace(/^Bearer /, '');
  if (token) ctx.db.app.run('DELETE FROM sessions WHERE token_hash=?', sha256(token));
  res.setHeader('Set-Cookie', cookie(SESSION_COOKIE, '', { maxAge: 0, secure: ctx.cfg.prod }));
  send(res, 200, { ok: true });
}

function me(ctx, req, res) {
  send(res, 200, { user: publicUser(requireUser(ctx, req)) });
}

// ---------- 작가 설정 (2026-11-23: 필터 조정값이 브라우저에만 저장돼 다른 컴퓨터에선 사라지고 같은 컴퓨터의 다른 작가에게 보이던 것) ----------
// { look: 필터 이름 | null, lookAdj: { 필터 이름: { strength: 0~1.5, adjust: { 항목: 숫자 } } } }
const PREF_NAME = /^[A-Za-z0-9_\-가-힣 .]{1,80}$/;
function cleanPrefs(b) {
  const out = {};
  if ('look' in b) {
    if (b.look !== null && !(typeof b.look === 'string' && PREF_NAME.test(b.look))) throw new HttpError(400, 'look은 필터 이름이나 null');
    out.look = b.look;
  }
  if ('lookAdj' in b) {
    const a = b.lookAdj;
    if (typeof a !== 'object' || a === null || Array.isArray(a) || Object.keys(a).length > 50) throw new HttpError(400, 'lookAdj 형식이 아니에요');
    out.lookAdj = {};
    for (const [k, v] of Object.entries(a)) {
      if (!PREF_NAME.test(k) || typeof v !== 'object' || v === null) throw new HttpError(400, 'lookAdj 형식이 아니에요');
      const st = Number(v.strength);
      if (!Number.isFinite(st) || st < 0 || st > 1.5) throw new HttpError(400, 'strength는 0~1.5');
      const adj = {};
      for (const [ak, av] of Object.entries(v.adjust || {}).slice(0, 20)) {
        if (!/^[a-z_]{1,20}$/.test(ak) || !Number.isFinite(Number(av)) || Math.abs(Number(av)) > 1000) throw new HttpError(400, 'adjust 형식이 아니에요');
        adj[ak] = Number(av);
      }
      out.lookAdj[k] = { strength: st, adjust: adj };
    }
  }
  // 피부 톤(2026-11-25): 필터와 따로 고르고 겹쳐 씀. 엔진 looks.SKIN_TONES
  if ('skin' in b) {
    const s = b.skin;
    if (s === null) out.skin = null;
    else {
      const st = Number(s?.s);
      if (typeof s !== 'object' || !['milky', 'lively', 'warm'].includes(s.key) || !Number.isFinite(st) || st < 0 || st > 1.5)
        throw new HttpError(400, 'skin은 {key: milky·lively·warm, s: 0~1.5} 또는 null');
      out.skin = { key: s.key, s: st };
    }
  }
  // 작가 정보(2026-12-09): 스튜디오 이름·연락처·이메일. show가 켜져 있으면 신랑·신부 페이지에 보임
  if ('studio' in b) {
    const t = b.studio;
    if (t === null) out.studio = null;
    else {
      if (typeof t !== 'object' || Array.isArray(t) || typeof t.show !== 'boolean') throw new HttpError(400, 'studio는 {name, phone, email, show} 또는 null');
      const str = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').trim() : '');
      const name = str(t.name), phone = str(t.phone), email = str(t.email);
      if (name.length > 40) throw new HttpError(400, '스튜디오 이름은 40자까지 적을 수 있어요');
      if (phone && !/^[0-9+\-() .]{3,30}$/.test(phone)) throw new HttpError(400, '연락처는 숫자와 - 로 적어 주세요');
      if (email && (email.length > 100 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email))) throw new HttpError(400, '이메일 형식을 확인해 주세요');
      out.studio = { name, phone, email, show: t.show };
    }
  }
  return out;
}

/** 신랑·신부 페이지에 보일 작가 정보: 보이기를 켰고 한 칸이라도 적었을 때만 */
export function publicStudio(prefs) {
  const t = prefs?.studio;
  if (!t?.show || !(t.name || t.phone || t.email)) return null;
  return { name: t.name || null, phone: t.phone || null, email: t.email || null };
}

export function readPrefs(ctx, userId) {
  const r = ctx.db.app.get('SELECT data FROM user_prefs WHERE user_id=?', userId);
  return r ? JSON.parse(r.data) : { look: null, lookAdj: {} };
}

function prefsGet(ctx, req, res) {
  send(res, 200, { prefs: readPrefs(ctx, requireUser(ctx, req).id) });
}

async function prefsPut(ctx, req, res) {
  const u = requireUser(ctx, req);
  const next = { ...readPrefs(ctx, u.id), ...cleanPrefs(await readJson(req, 32 * 1024)) };
  ctx.db.app.run('INSERT INTO user_prefs (user_id, data, updated_at) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at',
    u.id, JSON.stringify(next), now());
  send(res, 200, { prefs: next });
}

// ---------- 구글·카카오 (OAuth 2.0 인가 코드) ----------
// 흐름: /start → 회사 로그인 화면 → /callback?code&state → 토큰 교환 → 사용자 정보 → 우리 계정 찾기/만들기 → 세션 → 웹 화면으로
const PROVIDERS = {
  google: {
    scope: 'openid email profile',
    profile: (j) => ({ subject: String(j.sub), email: j.email_verified === true ? (j.email || null) : null, name: j.name || null }),
  },
  kakao: {
    scope: 'account_email profile_nickname',
    profile: (j) => ({ subject: String(j.id), email: j.kakao_account?.is_email_verified === true ? (j.kakao_account?.email || null) : null,
      name: j.kakao_account?.profile?.nickname || j.properties?.nickname || null }),
  },
};

function redirect(res, url, extraHeaders = {}) {
  res.writeHead(302, { Location: url, 'Cache-Control': 'no-store', ...extraHeaders });
  res.end();
}

function oauthStart(ctx, req, res, { provider }) {
  const p = ctx.cfg[provider];
  if (!PROVIDERS[provider]) throw new HttpError(404, '없는 로그인 방식이에요');
  if (!p) throw new HttpError(503, `${provider === 'google' ? '구글' : '카카오'} 로그인이 아직 설정되지 않았어요`);
  const state = crypto.randomBytes(24).toString('base64url');
  // 초대 코드는 state 쿠키에 같이 넣어 콜백까지 가져감(새 계정을 만들 때만 확인)
  const invite = normInvite(new URL(req.url, 'http://x').searchParams.get('invite'));
  const carry = /^[a-z0-9]{1,40}$/.test(invite) ? `.${invite}` : '';
  const u = new URL(p.authUrl);
  u.search = new URLSearchParams({ client_id: p.clientId, redirect_uri: `${ctx.cfg.publicUrl}/api/auth/${provider}/callback`,
    response_type: 'code', scope: PROVIDERS[provider].scope, state }).toString();
  redirect(res, u.toString(), { 'Set-Cookie': cookie(STATE_COOKIE, `${provider}.${state}${carry}`, { maxAge: 600, secure: ctx.cfg.prod, path: '/api/auth' }) });
}

async function oauthCallback(ctx, req, res, { provider }) {
  const p = ctx.cfg[provider];
  if (!PROVIDERS[provider] || !p) throw new HttpError(404, '없는 로그인 방식이에요');
  const url = new URL(req.url, 'http://x');
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  const saved = parseCookies(req)[STATE_COOKIE] || '';
  // 문장 대신 짧은 코드만 넘김 — 웹은 정해 둔 문장만 보여 줌(주소에 아무 문장이나 넣어 공식 안내처럼 보이게 하는 것 막기, 2026-12-08)
  const fail = (why) => redirect(res, `${ctx.cfg.webOrigin}/login?error=${encodeURIComponent(why)}`,
    { 'Set-Cookie': cookie(STATE_COOKIE, '', { maxAge: 0, path: '/api/auth' }) });
  const [sp, ss, sInvite = ''] = saved.split('.');
  if (!code || !state || sp !== provider || ss !== state) return fail('expired');
  const tok = await fetch(p.tokenUrl, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: p.clientId, client_secret: p.clientSecret,
      redirect_uri: `${ctx.cfg.publicUrl}/api/auth/${provider}/callback` }),
  });
  if (!tok.ok) return fail('token');
  const { access_token: at } = await tok.json();
  const ur = await fetch(p.userUrl, { headers: { Authorization: `Bearer ${at}` } });
  if (!ur.ok) return fail('profile');
  const prof = PROVIDERS[provider].profile(await ur.json());
  if (!prof.subject) return fail('empty');
  // 이미 연결된 계정 → 그 계정 / 같은 이메일의 기존 계정 → 연결 / 없으면 새로
  let user;
  const link = ctx.db.app.get('SELECT * FROM oauth_accounts WHERE provider=? AND subject=?', provider, prof.subject);
  if (link) user = ctx.db.app.get('SELECT * FROM users WHERE id=?', link.user_id);
  else {
    user = prof.email ? ctx.db.app.get('SELECT * FROM users WHERE email=?', prof.email.toLowerCase()) : null;
    // 새 계정이면 초대 확인(INVITE_ONLY). 같은 이메일의 기존 계정에 연결할 때는 필요 없음
    if (!user && ctx.cfg.inviteOnly && !inviteOpen(ctx.db, sInvite)) return fail('invite');
    try {
      user = ctx.db.app.tx(() => {
        let nu = user;
        if (!nu) {
          nu = createUser(ctx, { email: prof.email ? prof.email.toLowerCase() : null, name: prof.name });
          if (ctx.cfg.inviteOnly && !takeInvite(ctx.db, sInvite, nu.id)) throw new HttpError(403, INVITE_USED);
        }
        ctx.db.app.run('INSERT INTO oauth_accounts (provider, subject, user_id, email, created_at) VALUES (?,?,?,?,?)',
          provider, prof.subject, nu.id, prof.email, now());
        return nu;
      });
    } catch (e) {
      if (e instanceof HttpError) return fail('invite');   // 그사이 다른 사람이 같은 코드를 씀
      throw e;
    }
  }
  const token = crypto.randomBytes(32).toString('base64url');
  ctx.db.app.run('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?,?,?,?)',
    sha256(token), user.id, now(), isoAfter(ctx.cfg.sessionDays));
  // 로그인 뒤 결혼식 목록으로(2026-12-08 메인 페이지: `/`는 소개 페이지)
  redirect(res, `${ctx.cfg.webOrigin}/weddings`, { 'Set-Cookie': [
    cookie(SESSION_COOKIE, token, { maxAge: ctx.cfg.sessionDays * 86400, secure: ctx.cfg.prod }),
    cookie(STATE_COOKIE, '', { maxAge: 0, path: '/api/auth' })] });
}

export function authRoutes(router) {
  router.add('POST', '/api/auth/signup', signup)
    .add('POST', '/api/auth/login', login)
    .add('POST', '/api/auth/logout', logout)
    .add('GET', '/api/me', me)
    .add('GET', '/api/me/prefs', prefsGet)
    .add('PUT', '/api/me/prefs', prefsPut)
    .add('GET', '/api/auth/options', options)
    .add('POST', '/api/auth/reset', resetPassword)
    .add('GET', '/api/auth/:provider/start', oauthStart)
    .add('GET', '/api/auth/:provider/callback', oauthCallback);
}
