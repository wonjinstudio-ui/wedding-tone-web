// 베타 초대 코드(2026-12-09). 초대 주소(/login?mode=signup&invite=코드)로 들어오면 브라우저에 기억해 두고,
// 체험(/try)에 갔다 와도 가입할 때 함께 보냄. 서버(server/src/beta.js normInvite)와 같게 대소문자·빈칸 무시.
export const INVITE_KEY = "hantone_invite";

export function cleanInvite(s: string | null | undefined): string {
  const c = (s ?? "").trim().toLowerCase();
  return /^[a-z0-9]{1,40}$/.test(c) ? c : "";
}

/** 카카오·구글 시작 주소(초대 코드가 있으면 붙임) */
export function oauthStart(provider: "kakao" | "google", invite: string): string {
  const c = cleanInvite(invite);
  return `/api/auth/${provider}/start${c ? `?invite=${c}` : ""}`;
}
