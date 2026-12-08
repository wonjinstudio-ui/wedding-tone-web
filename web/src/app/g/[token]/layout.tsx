import type { Metadata } from "next";

// 신랑·신부 링크: 탭 제목은 '사진 보기'(작가용 서비스 소개 문구 대신), 검색에 안 나오게
export const metadata: Metadata = { title: "사진 보기", robots: { index: false, follow: false } };

export default function GalleryLayout({ children }: { children: React.ReactNode }) {
  return children;
}
