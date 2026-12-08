"use client";
// ① 가입·로그인 폼(2026-12-08 개편). 왼쪽 = 큰 제목 · 3단계 · 전후 사진, 오른쪽 = '시작하기': 카카오 → 구글 → 이메일 · '가입 없이 먼저 해 보기'. DESIGN.md 12절
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ArrowRight } from "lucide-react";
import { BrandImg, Logo } from "@/components/app/bits";
import { ThemeToggle } from "@/components/app/theme";
import { api, ApiError, COPY } from "@/lib/api";

const HOW: [string, string][] = [
  ["장면마다 한 장 보정", "신부 대기실, 본식 홀처럼 빛이 같은 사진끼리 자동으로 묶어요."],
  ["40장쯤 직접 맞추기", "골라 드린 사진을 키보드로 밝기·색만 맞춰요. 몇 분이면 끝나요."],
  ["전체 적용 후 다운로드", "맞춘 값을 전체에 적용해 셀렉본 JPG로 드려요."],
];

const LOGIN_ERRORS: Record<string, string> = {
  expired: "로그인 요청이 만료됐거나 맞지 않아요. 다시 시도해 주세요.",
  token: "카카오·Google에서 로그인 정보를 받지 못했어요. 다시 시도해 주세요.",
  profile: "카카오·Google에서 사용자 정보를 받지 못했어요. 다시 시도해 주세요.",
  empty: "카카오·Google 사용자 정보가 비어 있어요. 이메일로 가입해 주세요.",
  deleted: "계정을 지웠어요. 올린 사진과 결과도 곧 모두 지워져요.",
};

export function LoginForm() {
  const router = useRouter();
  const qc = useQueryClient();
  const params = useSearchParams();
  const [mode, setMode] = useState<"login" | "signup">(params.get("mode") === "signup" ? "signup" : "login");   // 체험 화면에서 오면 가입부터
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  // 주소의 ?error= 는 정해 둔 코드만 문장으로 바꿈. 아무 글이나 넣어도 화면에 공식 안내처럼 뜨던 것 막음(2026-12-08 점검)
  const [err, setErr] = useState<string | null>(() => {
    const c = params.get("error");
    return c ? LOGIN_ERRORS[c] ?? "로그인하지 못했어요. 다시 시도해 주세요." : null;
  });
  const [busy, setBusy] = useState(false);
  const [agree, setAgree] = useState(false);   // 가입할 때만: 이용 약관·개인정보 처리방침 동의(필수)

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null); setBusy(true);
    try {
      if (mode === "login") await api.login(email, pw); else await api.signup(email, pw, agree);
      await qc.invalidateQueries({ queryKey: ["me"] });
      router.replace("/");
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : "잠시 뒤에 다시 시도해 주세요");
    } finally { setBusy(false); }
  }

  // 가입 버튼이 왜 잠겼는지 한 줄로(2026-12-08 사용성 시험: 회색 버튼만 보여 이유를 몰랐음)
  const why = mode !== "signup" ? ""
    : !email ? (pw ? "이메일을 넣어 주세요" : "")
    : pw.length < 8 ? `비밀번호를 8자 이상 넣어 주세요${pw ? ` (지금 ${pw.length}자)` : ""}`
    : !agree ? "약관 동의에 체크해 주세요" : "";
  const blocked = !email || pw.length < (mode === "signup" ? 8 : 1) || (mode === "signup" && !agree);
  return (
    <main className="grid min-h-screen bg-page text-text lg:grid-cols-2">
      {/* 왼쪽: 무엇을 해 주는 서비스인가 */}
      <section className="hidden flex-col bg-bg px-14 py-12 lg:flex xl:px-16">
        <Logo />
        <h1 className="mt-11 text-[40px] font-bold leading-[1.15] tracking-[-0.03em]">결혼식 사진 천 장,<br />같은 톤 같은 밝기로.</h1>
        <p className="mt-3.5 text-[16px] leading-relaxed text-text-2">장면마다 한 장만 보정하면 나머지 사진이 그 색을 따라가요.</p>
        <ol className="mt-7 grid grid-cols-3 gap-4">
          {HOW.map(([t, d], i) => (
            <li key={t} className="text-[13px] leading-normal text-text-2">
              <span className="block text-[12px] text-text-3 tnum">{i + 1}</span>
              <b className="mt-1.5 block text-[14px] font-semibold text-text">{t}</b>
              <span className="mt-1 block">{d}</span>
            </li>
          ))}
        </ol>
        <figure className="relative mt-9 min-h-[280px] flex-1 overflow-hidden rounded-[20px] bg-raised">
          <BrandImg name="login-before.jpg" alt="찍은 그대로: 사진마다 색과 밝기가 다른 모습" className="absolute inset-0 size-full" />
          <div className="absolute inset-0" style={{ clipPath: "inset(0 0 0 50%)" }}>
            <BrandImg name="login-after.jpg" alt="한톤으로 맞춘 뒤: 같은 톤과 밝기" className="size-full" />
          </div>
          <span aria-hidden className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-white" />
          <figcaption>
            <span className="absolute bottom-3 left-3 rounded-md bg-black/55 px-2.5 py-1 text-[12px] text-white">찍은 그대로</span>
            <span className="absolute bottom-3 right-3 rounded-md bg-black/55 px-2.5 py-1 text-[12px] text-white">한톤으로 맞춘 뒤</span>
          </figcaption>
        </figure>
        <p className="mt-5 text-[13px] text-text-3">{COPY.noTraining}</p>
      </section>

      {/* 오른쪽: 시작하기 */}
      <section className="relative flex flex-col justify-center px-6 py-12 sm:px-12">
        <ThemeToggle className="absolute right-5 top-5" />
        <div className="mx-auto w-full max-w-[380px]">
          <Logo className="mb-8 lg:hidden" />
          <h2 className="text-[28px] font-bold tracking-[-0.02em]">{mode === "login" ? "로그인" : "이메일로 가입하기"}</h2>
          <p className="mt-1.5 text-[14px] text-text-2">{COPY.trial} {COPY.noPay}</p>

          <div className="mt-7 space-y-2.5">
            <a href="/api/auth/kakao/start"
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#FEE500] text-[15px] font-semibold text-black/85 transition hover:brightness-95">
              <KakaoIcon /> 카카오로 계속하기
            </a>
            <a href="/api/auth/google/start"
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-line-strong/50 bg-page text-[15px] font-medium transition hover:bg-hover">
              <GoogleIcon /> Google로 계속하기
            </a>
          </div>

          <p className="mt-3 text-center text-xs text-text-3">
            카카오·Google로 계속하면 <Link href="/terms" className="underline underline-offset-2">이용 약관</Link>과{" "}
            <Link href="/privacy" className="underline underline-offset-2">개인정보 처리방침</Link>에 동의하는 것으로 봐요.
          </p>

          <div className="my-6 flex items-center gap-3 text-xs text-text-3">
            <span className="h-px flex-1 bg-line" /> 또는 이메일로 <span className="h-px flex-1 bg-line" />
          </div>

          <form onSubmit={submit} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-sm text-text-2">이메일</Label>
              <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)}
                className="h-12 rounded-xl border-line-strong/50 bg-page px-4 text-md" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pw" className="text-sm text-text-2">비밀번호{mode === "signup" && <span className="text-text-3"> · 8자 이상</span>}</Label>
              <Input id="pw" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={8}
                value={pw} onChange={(e) => setPw(e.target.value)} className="h-12 rounded-xl border-line-strong/50 bg-page px-4 text-md" />
            </div>
            {mode === "signup" && (
              <label className="flex items-start gap-2.5 text-sm text-text-2">
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} aria-label="이용 약관과 개인정보 처리방침에 동의합니다(필수)" className="mt-0.5 size-4 accent-[var(--text)]" />
                <span>
                  <Link href="/terms" target="_blank" className="font-medium text-text underline underline-offset-2">이용 약관</Link>과{" "}
                  <Link href="/privacy" target="_blank" className="font-medium text-text underline underline-offset-2">개인정보 처리방침</Link>(사진의 국외 서버 처리 포함)에 동의합니다 <span className="text-text-3">(필수)</span>
                </span>
              </label>
            )}
            {err && <p role="alert" className="text-sm text-danger-fg">{err}</p>}
            {why && <p className="text-[13px] text-text-3">{why}</p>}
            <Button type="submit" disabled={blocked || busy} className="h-[50px] w-full rounded-xl text-[15px]">
              {busy ? "잠시만요…" : mode === "login" ? "로그인" : "가입하고 시작하기"}
            </Button>
          </form>
          <p className="mt-5 text-center text-sm text-text-2">
            {mode === "login" ? "처음이신가요? " : "이미 계정이 있나요? "}
            <button type="button" className="font-medium text-text underline underline-offset-4"
              onClick={() => { setMode(mode === "login" ? "signup" : "login"); setErr(null); }}>
              {mode === "login" ? "이메일로 가입" : "로그인"}
            </button>
          </p>
          <Link href="/try" className="mt-7 flex items-center justify-between rounded-[14px] bg-raised p-4 text-[14px] transition-colors hover:bg-hover">
            <span><b className="font-semibold">가입 없이 먼저 해 보기</b><span className="mt-0.5 block text-[13px] text-text-2">사진 10장까지 · 1시간 뒤 자동 삭제</span></span>
            <ArrowRight aria-hidden className="size-[18px] text-text-2" />
          </Link>
        </div>
      </section>
    </main>
  );
}

function KakaoIcon() {
  return <svg aria-hidden width="18" height="18" viewBox="0 0 24 24"><path fill="currentColor" d="M12 3C6.48 3 2 6.5 2 10.8c0 2.78 1.86 5.22 4.66 6.6-.2.75-.74 2.72-.85 3.14-.13.52.19.51.4.37.17-.11 2.66-1.8 3.74-2.53.66.1 1.34.15 2.05.15 5.52 0 10-3.5 10-7.73C22 6.5 17.52 3 12 3z" /></svg>;
}
function GoogleIcon() {
  return (
    <svg aria-hidden width="18" height="18" viewBox="0 0 24 24">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.43.34-2.09V7.07H2.18A11 11 0 0 0 1 12c0 1.77.43 3.45 1.18 4.93l3.66-2.84z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.07l3.66 2.84C6.71 7.31 9.14 5.38 12 5.38z" />
    </svg>
  );
}
