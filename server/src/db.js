// 데이터베이스: 지금은 Node 내장 SQLite(개발). 운영 PostgreSQL로 갈 때 이 파일만 바꾸도록 SQL을 여기에 모음.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const APP_SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,                 -- 'u' + 12자 (엔진의 작가 id로도 씀: 필터 폴더)
  email TEXT UNIQUE,
  password_hash TEXT,                  -- 구글·카카오만 쓰면 비어 있음
  name TEXT,
  free_weddings_left INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  terms_version TEXT,                  -- 동의한 약관·처리방침 판(예: '2026-11-trial')
  terms_agreed_at TEXT,
  deleted_at TEXT,                     -- 탈퇴: 이메일·이름을 지우고 이 시각을 남김(결제 기록 보관 때문에 행은 남김)
  sub_until TEXT                       -- 월 무제한: 이 시각까지 결혼식마다 결제 없이 다운로드(2026-12-08)
);
CREATE TABLE IF NOT EXISTS oauth_accounts (
  provider TEXT NOT NULL, subject TEXT NOT NULL, user_id TEXT NOT NULL REFERENCES users(id),
  email TEXT, created_at TEXT NOT NULL, PRIMARY KEY (provider, subject)
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL, expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS weddings (
  id TEXT PRIMARY KEY,                 -- 'w' + 12자 (워커·엔진의 결혼식 id)
  user_id TEXT NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  paid INTEGER NOT NULL DEFAULT 0,     -- 다운로드 권한(체험 사용 또는 결제)
  paid_via TEXT,                       -- 'free' | 'payment' | 'subscription'
  created_at TEXT NOT NULL,
  delete_at TEXT NOT NULL,             -- 이 시각이 지나면 사진·결과 자동 삭제
  deleted_at TEXT,
  planned INTEGER,                     -- 올리려던 장수(폴더의 JPG 수). 새로고침 뒤에도 '몇 장 빠졌는지' 알려 주려고
  share_token TEXT,                    -- 신랑·신부 링크(/g/토큰). 비우면 링크가 막힘 (2026-12-08)
  share_pin TEXT,                      -- 링크 비밀번호 숫자 4자리. 작가가 다시 볼 수 있게 그대로 둠(계정 비밀번호가 아님)
  share_key TEXT,                      -- 비밀번호 4자리를 맞힌 브라우저에 주는 쿠키 값. 링크를 다시 만들면 바뀜
  share_created_at TEXT,
  share_limit INTEGER,                 -- 신랑·신부가 고를 수 있는 장수(작가가 정함). NULL이면 제한 없음(장수 전에 만든 옛 링크)
  share_submitted_at TEXT,             -- 신랑·신부가 '다 골랐어요'를 누른 시각. 있으면 하트·메모 잠김
  share_opened_at TEXT,                -- 신랑·신부가 비밀번호를 맞혀 링크를 처음 연 시각(작가 현황, 2026-12-09). 새 링크로 바꾸면 비움
  share_seen_at TEXT                   -- 링크를 마지막으로 연 시각(1분에 한 번만 적음)
);
CREATE INDEX IF NOT EXISTS weddings_user ON weddings(user_id, created_at);
CREATE TABLE IF NOT EXISTS user_prefs (   -- 작가 설정(계정에 저장 — 다른 컴퓨터에서도 같게): 고른 필터·필터별 조정값
  user_id TEXT PRIMARY KEY REFERENCES users(id), data TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS share_picks (  -- 신랑·신부가 링크에서 고른 사진·메모 → 작가의 정밀 보정 목록
  wedding_id TEXT NOT NULL REFERENCES weddings(id), name TEXT NOT NULL, picked INTEGER NOT NULL DEFAULT 0, note TEXT,
  updated_at TEXT NOT NULL, PRIMARY KEY (wedding_id, name)
);
CREATE TABLE IF NOT EXISTS trials (        -- 가입 전 체험: 사진 10장까지, 1시간 뒤 삭제 (2026-12-08)
  id TEXT PRIMARY KEY,                 -- 't' + 12자 (워커·엔진에는 결혼식 id처럼 씀)
  key_hash TEXT NOT NULL,              -- 브라우저 쿠키 값의 sha256
  ip_hash TEXT, created_at TEXT NOT NULL, delete_at TEXT NOT NULL, deleted_at TEXT,
  ready INTEGER NOT NULL DEFAULT 0     -- 장면마다 기준 사진을 자동으로 정했는지
);
CREATE TABLE IF NOT EXISTS invites (       -- 베타(2026-12-09): 한 번 쓰는 초대 코드. INVITE_ONLY=1이면 새 계정에 필요
  code TEXT PRIMARY KEY, note TEXT, created_at TEXT NOT NULL,
  used_by TEXT REFERENCES users(id), used_at TEXT
);
CREATE TABLE IF NOT EXISTS password_resets (  -- 비밀번호 다시 만들기 링크(24시간, 한 번). 토큰은 sha256만
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL, expires_at TEXT NOT NULL, used_at TEXT
);
CREATE TABLE IF NOT EXISTS feedback (       -- 작업 화면의 '의견 보내기'
  id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id), text TEXT NOT NULL,
  path TEXT, wedding_id TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, wedding_id TEXT, amount INTEGER NOT NULL, currency TEXT NOT NULL,
  provider TEXT NOT NULL, status TEXT NOT NULL, provider_ref TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
`;

// wsnap/jobs.py 의 SCHEMA_SQLITE 와 같은 표(워커가 먼저 만들 수도, 이쪽이 먼저 만들 수도 있음)
const JOBS_SCHEMA = `
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY, wedding_id TEXT NOT NULL, kind TEXT NOT NULL, params TEXT DEFAULT '{}',
  state TEXT NOT NULL DEFAULT 'queued', progress REAL DEFAULT 0, message TEXT, result TEXT, error TEXT,
  attempts INTEGER DEFAULT 0, worker TEXT,
  created_at TEXT NOT NULL, started_at TEXT, finished_at TEXT, heartbeat_at TEXT);
CREATE INDEX IF NOT EXISTS jobs_queue ON jobs(state, created_at);
CREATE INDEX IF NOT EXISTS jobs_wedding ON jobs(wedding_id, state);
`;

export const now = () => new Date().toISOString().replace(/\.\d+Z$/, '+00:00');
export const isoAfterMs = (ms) => new Date(Date.now() + ms).toISOString().replace(/\.\d+Z$/, '+00:00');
export const isoAfter = (days) => new Date(Date.now() + days * 86400e3).toISOString().replace(/\.\d+Z$/, '+00:00');
const B32 = 'abcdefghijklmnopqrstuvwxyz234567';
export function newId(prefix) {
  const b = crypto.randomBytes(12);
  return prefix + Array.from(b, (x) => B32[x & 31]).join('');
}

function open(file, schema) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;');
  db.exec(schema);
  return db;
}

export function openDbs(cfg) {
  const app = open(cfg.appDb, APP_SCHEMA);
  // 2026-11-24 페르소나 6차: 업로드 도중 새로고침하면 몇 장을 올리려던 건지 몰라 일부만으로 처리를 시작할 수 있었음 → 올리려던 장수를 기억
  if (!app.prepare('PRAGMA table_info(weddings)').all().some((c) => c.name === 'planned')) {
    app.exec('ALTER TABLE weddings ADD COLUMN planned INTEGER');
  }
  // 2026-11-24: 가입 동의 기록·계정 탈퇴
  const ucols = app.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  for (const c of ['terms_version', 'terms_agreed_at', 'deleted_at', 'sub_until']) if (!ucols.includes(c)) app.exec(`ALTER TABLE users ADD COLUMN ${c} TEXT`);
  // 2026-12-08: 신랑·신부 링크
  const wcols = app.prepare('PRAGMA table_info(weddings)').all().map((c) => c.name);
  for (const c of ['share_token', 'share_pin', 'share_key', 'share_created_at']) if (!wcols.includes(c)) app.exec(`ALTER TABLE weddings ADD COLUMN ${c} TEXT`);
  // 2026-12-08: 신랑·신부 셀렉(고를 장수·다 골랐어요)
  if (!wcols.includes('share_limit')) app.exec('ALTER TABLE weddings ADD COLUMN share_limit INTEGER');
  if (!wcols.includes('share_submitted_at')) app.exec('ALTER TABLE weddings ADD COLUMN share_submitted_at TEXT');
  // 2026-12-08: 링크 기간(share_until)과 '원본은 지우고 링크만 남김'(work_deleted_at)
  for (const c of ['share_until', 'work_deleted_at']) if (!wcols.includes(c)) app.exec(`ALTER TABLE weddings ADD COLUMN ${c} TEXT`);
  // 2026-12-09: 작가 현황 페이지 — 신랑·신부가 링크를 연 시각
  for (const c of ['share_opened_at', 'share_seen_at']) if (!wcols.includes(c)) app.exec(`ALTER TABLE weddings ADD COLUMN ${c} TEXT`);
  app.exec('CREATE UNIQUE INDEX IF NOT EXISTS weddings_share ON weddings(share_token) WHERE share_token IS NOT NULL');
  const jobs = open(cfg.jobsDb, JOBS_SCHEMA);
  const q = (db) => ({
    get: (sql, ...a) => db.prepare(sql).get(...a),
    all: (sql, ...a) => db.prepare(sql).all(...a),
    run: (sql, ...a) => db.prepare(sql).run(...a),
    tx: (fn) => { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } },
  });
  return { app: q(app), jobs: q(jobs), close: () => { app.close(); jobs.close(); } };
}

// ---------- 작업 대기열(워커가 가져감) ----------
export function submitJob(db, weddingId, kind, params = {}) {
  const id = crypto.randomUUID();
  db.jobs.run(`INSERT INTO jobs (id, wedding_id, kind, params, created_at, message) VALUES (?,?,?,?,?, '대기 중')`,
    id, weddingId, kind, JSON.stringify(params), now());
  return id;
}

// 내보내기 결과의 갤러리 파일 이름 목록(수천 개)은 화면 폴링에 보낼 필요가 없음
const stripNames = (x) => (x && x.gallery ? { ...x, gallery: { prefix: x.gallery.prefix, count: (x.gallery.names || []).length } } : x);

export function jobView(r) {
  if (!r) return null;
  return {
    id: r.id, kind: r.kind, state: r.state, progress: r.progress, message: r.message,
    look_name: r.kind === 'export' ? (JSON.parse(r.params || '{}').look_name ?? null) : undefined,
    result: r.result ? stripNames(JSON.parse(r.result)) : null,
    // 워커의 자세한 오류(파이썬 추적 정보)는 작가에게 보이지 않게 첫 줄만
    error: r.error ? String(r.error).split('\n')[0] : null,
    created_at: r.created_at, finished_at: r.finished_at,
    elapsed_s: elapsedS(r),
  };
}

// 진행 중인 작업이 시작한 뒤 지난 초(서버 시계). 화면이 남은 시간을 계산함(2026-12-09)
function elapsedS(r) {
  const t = r.state === 'running' && r.started_at ? Date.parse(r.started_at) : NaN;
  return Number.isFinite(t) ? Math.max(0, Math.round((Date.now() - t) / 1000)) : null;
}

export function activeJob(db, weddingId) {
  return db.jobs.get(`SELECT * FROM jobs WHERE wedding_id=? AND state IN ('queued','running') ORDER BY created_at LIMIT 1`, weddingId);
}

export function lastJob(db, weddingId, kind) {
  return db.jobs.get(`SELECT * FROM jobs WHERE wedding_id=? AND kind=? ORDER BY created_at DESC LIMIT 1`, weddingId, kind);
}
