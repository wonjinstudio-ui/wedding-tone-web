"use client";
// 비밀번호 다시 만들기 폼(2026-12-09 베타). 로그인 화면과 같은 가운데 한 칸. 바꾸면 서버가 기존 로그인을 끊고 새로 로그인시킴 → 내 결혼식으로
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/app/bits";
import { ThemeToggle } from "@/components/app/theme";
import { api, ApiError } from "@/lib/api";
import { LIST } from "@/lib/entry";

export function ResetForm() {
  const router = useRouter();
  const qc = useQueryClient();
  // 토큰은 주소의 # 뒤(서버 접속 기록에 남지 않게). 옛 모양 ?token= 도 받음
  const query = useSearchParams().get("token") ?? "";
  const [token, setToken] = useState(query);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    const h = new URLSearchParams(window.location.hash.slice(1)).get("token");
    if (h) setToken(h);   // eslint-disable-line react-hooks/set-state-in-effect -- 주소의 # 뒤는 그린 뒤에만 읽을 수 있음
    setChecked(true);
  }, []);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const broken = checked && !token ? "링크가 온전하지 않아요. 받은 링크를 그대로 열어 주세요." : null;
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null); setBusy(true);
    try {
      await api.resetPassword(token, pw);
      qc.clear();
      router.replace(LIST);
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : "잠시 뒤에 다시 시도해 주세요");
    } finally { setBusy(false); }
  }

  const why = !pw ? "" : pw.length < 8 ? `8자 이상 넣어 주세요 (지금 ${pw.length}자)` : pw2 && pw2 !== pw ? "두 비밀번호가 달라요" : "";
  const blocked = !token || pw.length < 8 || pw !== pw2;
  return (
    <main className="relative flex min-h-screen flex-col justify-center bg-page px-6 py-16 text-text sm:px-12">
      <ThemeToggle className="absolute right-5 top-5" />
      <div className="mx-auto w-full max-w-[380px]">
        <Link href="/login" aria-label="로그인으로" className="mb-8 inline-flex"><Logo /></Link>
        <h1 className="text-[28px] font-bold tracking-[-0.02em]">비밀번호 다시 만들기</h1>
        <p className="mt-1.5 text-[14px] text-text-2">새 비밀번호를 정하면 바로 로그인돼요. 다른 기기의 로그인은 끊겨요.</p>
        <form onSubmit={submit} className="mt-7 space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="pw" className="text-sm text-text-2">새 비밀번호<span className="text-text-3"> · 8자 이상</span></Label>
            <Input id="pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)}
              className="h-12 rounded-xl border-line-strong/50 bg-page px-4 text-md" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pw2" className="text-sm text-text-2">한 번 더</Label>
            <Input id="pw2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)}
              className="h-12 rounded-xl border-line-strong/50 bg-page px-4 text-md" />
          </div>
          {(err ?? broken) && <p role="alert" className="text-sm text-danger-fg">{err ?? broken}</p>}
          {why && <p className="text-[13px] text-text-3">{why}</p>}
          <Button type="submit" disabled={blocked || busy} className="h-[50px] w-full rounded-xl text-[15px]">
            {busy ? "잠시만요…" : "바꾸고 로그인"}
          </Button>
        </form>
        <p className="mt-5 text-center text-sm text-text-2">
          <Link href="/login" className="font-medium text-text underline underline-offset-4">로그인 화면으로</Link>
        </p>
      </div>
    </main>
  );
}
