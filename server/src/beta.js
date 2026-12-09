// 베타 운영(2026-12-09): 초대 코드, 비밀번호 다시 만들기 링크, 의견 목록. 메일 발송이 없어 운영자가 서버 명령(scripts/admin.mjs)으로 주소를 만들어 직접 전함.
// 여기는 DB만 다루는 함수 — 화면 쪽 길(가입·재설정)은 auth.js, 의견 보내기는 feedback.js, 명령은 scripts/admin.mjs
import crypto from 'node:crypto';
import { newId, now, isoAfterMs } from './db.js';

export const RESET_HOURS = 24;
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

/** 주소·입력칸의 코드 → 비교용(대소문자·앞뒤 빈칸 무시) */
export const normInvite = (c) => String(c ?? '').trim().toLowerCase();

/** 한 번 쓰는 초대 코드. note: 누구에게 보냈는지 운영자 메모(예: '인스타 @작가') */
export function createInvite(db, note = null) {
  const code = newId('').slice(0, 10);
  db.app.run('INSERT INTO invites (code, note, created_at) VALUES (?,?,?)', code, note ? String(note).slice(0, 200) : null, now());
  return code;
}

/** 아직 쓰지 않은 코드면 true */
export function inviteOpen(db, code) {
  const c = normInvite(code);
  return !!c && !!db.app.get('SELECT 1 FROM invites WHERE code=? AND used_by IS NULL', c);
}

/** 코드를 이 사용자가 썼다고 표시. 이미 쓰였으면 false(같은 트랜잭션 안에서 계정 만들기와 함께 부를 것) */
export function takeInvite(db, code, userId) {
  return db.app.run('UPDATE invites SET used_by=?, used_at=? WHERE code=? AND used_by IS NULL', userId, now(), normInvite(code)).changes === 1;
}

export function listInvites(db) {
  return db.app.all(`SELECT i.code, i.note, i.created_at, i.used_at, u.email AS used_email
    FROM invites i LEFT JOIN users u ON u.id = i.used_by ORDER BY i.created_at DESC`);
}

/** 비밀번호 다시 만들기 링크용 토큰(24시간, 한 번). 탈퇴했거나 없는 이메일이면 null */
export function createReset(db, email) {
  const u = db.app.get('SELECT id FROM users WHERE email=? AND deleted_at IS NULL', String(email || '').trim().toLowerCase());
  if (!u) return null;
  const token = crypto.randomBytes(32).toString('base64url');
  db.app.run('UPDATE password_resets SET used_at=? WHERE user_id=? AND used_at IS NULL', now(), u.id);   // 새 링크를 만들면 옛 링크는 못 씀
  db.app.run('INSERT INTO password_resets (token_hash, user_id, created_at, expires_at) VALUES (?,?,?,?)',
    sha256(token), u.id, now(), isoAfterMs(RESET_HOURS * 3600e3));
  return token;
}

/** 쓸 수 있는 토큰이면 사용자 id를 돌려주고 쓴 것으로 표시. 아니면 null */
export function takeReset(db, token) {
  const r = db.app.get('SELECT * FROM password_resets WHERE token_hash=?', sha256(String(token || '')));
  if (!r || r.used_at || r.expires_at < now()) return null;
  if (db.app.run('UPDATE password_resets SET used_at=? WHERE token_hash=? AND used_at IS NULL', now(), r.token_hash).changes !== 1) return null;
  db.app.run('UPDATE password_resets SET used_at=? WHERE user_id=? AND used_at IS NULL', now(), r.user_id);   // 남은 링크도 닫음
  const u = db.app.get('SELECT id FROM users WHERE id=? AND deleted_at IS NULL', r.user_id);
  return u ? u.id : null;
}

export function addFeedback(db, { userId, text, path = null, weddingId = null }) {
  const id = newId('f');
  db.app.run('INSERT INTO feedback (id, user_id, text, path, wedding_id, created_at) VALUES (?,?,?,?,?,?)', id, userId, text, path, weddingId, now());
  return id;
}

export function listFeedback(db, limit = 30) {
  return db.app.all(`SELECT f.created_at, f.text, f.path, f.wedding_id, u.email
    FROM feedback f LEFT JOIN users u ON u.id = f.user_id ORDER BY f.created_at DESC, f.rowid DESC LIMIT ?`, limit);
}
