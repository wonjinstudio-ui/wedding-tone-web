// 작업 화면의 '의견 보내기'(2026-12-09 베타). 로그인한 작가만, 글 2000자까지. 운영자는 서버에서 `hantone feedback`으로 읽음
import { HttpError, readJson, rateLimiter, send } from './http.js';
import { requireUser } from './auth.js';
import { addFeedback } from './beta.js';

const limit = rateLimiter(5, 60_000);
export const FEEDBACK_MAX = 2000;

async function postFeedback(ctx, req, res) {
  const u = requireUser(ctx, req);
  limit('fb:' + u.id);
  const b = await readJson(req, 32 * 1024);
  // 제어 문자는 버림(운영자가 터미널에서 읽을 때 화면을 속이는 글자 막기). 줄바꿈·탭은 둠
  const text = String(b.text ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '').trim();
  if (!text) throw new HttpError(400, '의견을 적어 주세요');
  if (text.length > FEEDBACK_MAX) throw new HttpError(400, `${FEEDBACK_MAX}자까지 보낼 수 있어요`);
  // 어느 화면에서 보냈는지: 우리 사이트 안 경로만, 결혼식은 본인 것만 남김
  const path = typeof b.path === 'string' && /^\/[\w\-/.%[\]]{0,200}$/.test(b.path) ? b.path : null;
  const wid = typeof b.wedding_id === 'string' && ctx.db.app.get('SELECT 1 FROM weddings WHERE id=? AND user_id=?', b.wedding_id, u.id) ? b.wedding_id : null;
  addFeedback(ctx.db, { userId: u.id, text, path, weddingId: wid });
  send(res, 201, { ok: true });
}

export function feedbackRoutes(router) {
  router.add('POST', '/api/feedback', postFeedback);
}
