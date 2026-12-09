// 운영자 연락 이메일(2026-12-09 베타). 약관·처리방침·소개 페이지 바닥글·로그인 화면이 모두 이 값을 씀.
// help@hantone.app: Cloudflare 메일 전달로 받아 운영자 Gmail에서 읽고, Gmail '다른 주소에서 보내기'로 답장.
// 바꿀 때는 여기 한 곳만 고치면 됨(메일 서비스를 바꾸면 처리방침 4·5조도 같이).
export const CONTACT_EMAIL = "help@hantone.app";
/** 아직 빈칸인지(빈칸이면 mailto 링크를 만들지 않음) */
export const contactReady = () => CONTACT_EMAIL.includes("@");
