import type { NextConfig } from "next";

// 화면만 맡는다. /api/* 는 03_web/server(Node API)로 넘긴다(같은 주소라 로그인 쿠키가 그대로 동작).
const API_ORIGIN = process.env.API_ORIGIN || "http://127.0.0.1:8781";

const nextConfig: NextConfig = {
  devIndicators: false,
  // 2026-12-09: 필터·피부 톤 단계를 뺌(필터가 다운로드 시간의 약 3/4) → 예전 주소(즐겨찾기·열린 창)는 다운로드로. 화면 코드는 git 기록에 있음
  async redirects() {
    return [{ source: "/w/:id/filter", destination: "/w/:id/download", permanent: false }];
  },
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_ORIGIN}/api/:path*` }];
  },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;
