// 소개 페이지 `/`(2026-12-08 메인 페이지, 설계 3-1). 로그인 쿠키가 있으면 src/proxy.ts가 그리기 전에 /weddings로 보냄
import { homeMetadata, Landing } from "@/components/home/landing";

export const metadata = homeMetadata;

export default function Home() {
  return <Landing signedIn={false} />;
}
