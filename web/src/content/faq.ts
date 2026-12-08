// 자주 묻는 질문(2026-12-08 메인 페이지, 설계 ⑦). 사용 설명서(/guide#faq)와 소개 페이지가 같은 문장을 쓰도록 한 곳에 둠.
// 설명서는 raw를 뺀 6개를 이 순서대로, 소개 페이지는 HOME_FAQ 순서로 그림.
// raw 답은 name-guide.tsx 'RAW로만 찍는다면?'과 같은 말 — 한쪽을 고치면 같이 고칠 것.
import { COPY } from "../lib/api";

export type FaqKey = "names" | "scene" | "ref" | "kept" | "storage" | "couple" | "raw";

export const FAQ: { key: FaqKey; q: string; a: string }[] = [
  { key: "names", q: "JPG 이름을 이미 바꿔서 올렸어요.", a: "보정과 다운로드는 그대로 돼요. 다만 셀렉 목록의 이름이 원본과 달라서 라이트룸에서 바로 걸러지지 않아요. 다음 결혼식부터는 카메라가 붙인 이름 그대로 올려 주세요." },
  { key: "scene", q: "'장면'이 뭐예요?", a: "같은 빛에서 찍힌 사진 묶음이에요. 신부 대기실 창가, 본식 홀 조명, 해 질 녘 야외처럼 빛이 다르면 다른 장면이 돼요. 한톤이 자동으로 나눠요." },
  { key: "ref", q: "기준 사진은 꼭 한톤이 고른 걸 써야 하나요?", a: "아니요. '다른 사진을 기준으로 바꾸기'로 언제든 바꿀 수 있어요. 그 장면의 빛을 가장 잘 대표하는 사진이 좋아요." },
  { key: "kept", q: "직접 맞춘 사진이 나중에 바뀌지는 않나요?", a: "바뀌지 않아요. 나머지 사진에 다시 적용해도 작가님이 직접 맞춘 사진은 그대로 남아요." },
  { key: "storage", q: "사진은 얼마나 보관돼요? 다른 데 쓰이나요?", a: `${COPY.retention} ${COPY.retentionLink} ${COPY.noTraining}` },
  { key: "couple", q: "신랑·신부도 가입해야 하나요?", a: "아니요. 링크와 비밀번호 4자리만 있으면 휴대폰에서 바로 열려요." },
  { key: "raw", q: "RAW도 올릴 수 있나요?", a: "카메라 JPG만 올려요. RAW로만 찍는다면 라이트룸에서 JPG로 내보낼 때 '파일 이름 바꾸기'를 끄고 원래 이름으로 내보내세요." },
];

/** 소개 페이지에 보이는 질문(설계 ⑦) */
export const HOME_FAQ: FaqKey[] = ["scene", "storage", "couple", "kept", "raw"];

/** 설명서에 보이는 질문 — RAW는 설명서 #names 구역 본문에 이미 있어서 뺌 */
export const GUIDE_FAQ = FAQ.filter((f) => f.key !== "raw");
