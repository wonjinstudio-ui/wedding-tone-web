// 첫 주소 나누기(2026-12-08 메인 페이지, 설계 3-1). 외부 import 없음 — proxy.ts와 시험(test/entry.test.ts)이 함께 씀
/** 결혼식 목록 주소. 목록으로 가는 모든 곳이 이것을 씀 */
export const LIST = "/weddings";
/** 서버(server/src/auth.js)가 심는 로그인 쿠키 이름 */
export const SESSION_COOKIE = "ws_session";

/** `/`이고 로그인 쿠키가 있으면 결혼식 목록으로. 쿠키가 있는지만 봄 — 만료된 쿠키는 목록 화면의 401 흐름이 지우고 /login으로 보냄 */
export function entryRedirect(pathname: string, hasSession: boolean): string | null {
  return pathname === "/" && hasSession ? LIST : null;
}
