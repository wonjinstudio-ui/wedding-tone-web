import type { Metadata } from "next";
import localFont from "next/font/local";
import { Providers } from "@/components/app/providers";
import "./globals.css";

// Pretendard Variable 하나만(OFL-1.1). DESIGN.md 5절 — 2026-12-08 고운바탕 제목 없앰
const pretendard = localFont({
  src: "../../node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2",
  variable: "--font-pretendard",
  weight: "45 920",
  display: "swap",
});

export const metadata: Metadata = {
  // 공유 미리보기 그림(/brand/og.jpg) 주소의 도메인. 서버의 WEB_ORIGIN과 같은 값(비밀값 아님).
  // `/`는 미리 그려 두는 페이지라 이 값이 `next build` 때 박힘 → 빌드할 때 환경에 있어야 함(deploy/install.sh가 넘김). 빈 값이면 로컬 주소
  metadataBase: new URL(process.env.WEB_ORIGIN || "http://localhost:5173"),
  title: "한톤 — 결혼식 전체 톤·밝기 맞추기",
  description: "장면마다 기준 사진 한 장과 40장쯤만 직접 맞추면 결혼식 전체를 그 색으로 맞춰 드려요.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" className={`${pretendard.variable} h-full`} suppressHydrationWarning>
      <body className="min-h-full">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
