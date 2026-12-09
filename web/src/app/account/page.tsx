"use client";
// 계정: 내 정보 + 계정 삭제(탈퇴). 2026-11-24 — 개인정보 처리방침의 '탈퇴' 권리를 화면에서 바로 쓸 수 있게
import Link from "next/link";
import { useState } from "react";
import { History as HistoryIcon, Trash2 } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { OuterShell } from "@/components/app/outer-shell";
import { api, ApiError, fmt, type History } from "@/lib/api";
import { useMe } from "@/lib/hooks";

export default function AccountPage() {
  const me = useMe();
  const u = me.data?.user;
  const [open, setOpen] = useState(false);
  const [secret, setSecret] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function remove(e: React.FormEvent) {
    e.preventDefault();
    if (!u) return;
    setBusy(true); setErr(null);
    try {
      await api.deleteAccount(u.has_password ? { password: secret } : { confirm: secret });
      // 화면을 새로 불러 로그인 화면으로(캐시를 먼저 비우면 '로그인 필요' 이동이 안내 문구를 덮어썼음)
      window.location.replace("/login?error=deleted");
    } catch (x) {
      setErr(x instanceof ApiError ? x.message : "지우지 못했어요. 잠시 뒤 다시 시도해 주세요");
    } finally { setBusy(false); }
  }

  return (
    <OuterShell>
      <div className="mx-auto max-w-[820px] pt-12">
        <h1 className="text-[34px] font-bold tracking-[-0.03em] sm:text-[40px]">계정</h1>
        <dl className="mt-7 rounded-[18px] bg-panel px-6 py-2 text-sm shadow-card">
          <Row k="이메일" v={u?.email ?? u?.name ?? "-"} />
          <Row k="로그인 방법" v={u ? (u.has_password ? "이메일·비밀번호" : "구글·카카오") : "-"} />
          <Row k="가입일" v={u?.created_at ? fmt.date(u.created_at) : "-"} />
          <Row k="결제" v={!u ? "-" : u.sub_until ? `월 무제한 · ${fmt.date(u.sub_until)}까지` : u.free_weddings_left > 0 ? `무료 ${u.free_weddings_left}건 남음` : "결혼식 1건씩"} last />
        </dl>
        <WorkHistory />
        <p className="mt-6 text-sm text-text-2">
          <Link href="/terms" className="underline underline-offset-4">이용 약관</Link> ·{" "}
          <Link href="/privacy" className="underline underline-offset-4">개인정보 처리방침</Link>
        </p>

        <section className="mt-14 rounded-[18px] bg-panel p-6 shadow-card">
          <h2 className="flex items-center gap-2 text-md font-semibold"><Trash2 className="size-4 text-text-2" aria-hidden />계정 삭제</h2>
          <p className="mt-2 text-sm text-text-2">
            계정을 지우면 올린 사진, 만든 결과(ZIP), 내 필터와 설정이 모두 지워지고 되살릴 수 없어요. 원본은 따로 보관해 두세요.
          </p>
          {!open ? (
            <Button variant="ghost" className="mt-4 h-10 px-4 text-danger-fg" onClick={() => { setOpen(true); setSecret(""); setErr(null); }}>계정 삭제…</Button>
          ) : (
            <form onSubmit={remove} className="mt-4 space-y-3">
              <label className="block text-sm text-text-2" htmlFor="secret">
                {u?.has_password ? "확인을 위해 비밀번호를 입력해 주세요" : "확인을 위해 '탈퇴'라고 입력해 주세요"}
              </label>
              <Input id="secret" type={u?.has_password ? "password" : "text"} autoComplete={u?.has_password ? "current-password" : "off"}
                value={secret} onChange={(e) => setSecret(e.target.value)} className="h-11 max-w-sm rounded-xl" />
              {err && <p role="alert" className="text-sm text-danger-fg">{err}</p>}
              <div className="flex gap-3">
                <Button type="submit" variant="destructive" disabled={busy || !secret} className="h-10 px-4">{busy ? "지우는 중…" : "계정과 모든 사진 지우기"}</Button>
                <Button type="button" variant="ghost" className="h-10 px-4" onClick={() => setOpen(false)}>취소</Button>
              </div>
            </form>
          )}
        </section>
      </div>
    </OuterShell>
  );
}

const STYLE_LABEL: Record<string, string> = { contrast: "대비", saturation: "채도", sharpen: "샤프닝", vignette: "비네팅" };
const PAID_LABEL: Record<string, string> = { free: "무료", payment: "1건 결제", subscription: "월 무제한" };

/** 내 작업 기록(2026-12-08, 28번 배울 점 5): 결혼식마다 실제로 일어난 일만 보여 줌. 직접 맞출 장수가 줄어든다는 약속은 하지 않음 */
function WorkHistory() {
  const hq = useQuery({ queryKey: ["history"], queryFn: api.history });
  const h: History | undefined = hq.data;
  if (!h) return null;
  const st = h.ref_style;
  const n = (v: number | null, unit: string) => (v === null ? "—" : `${fmt.n(v)}${unit}`);
  return (
    <section className="mt-14">
      <h2 className="flex items-center gap-2 text-md font-semibold"><HistoryIcon className="size-4 text-text-2" aria-hidden />내 작업 기록</h2>
      <p className="mt-2 text-sm text-text-2">
        결혼식 {fmt.n(h.totals.weddings)}건 · 다운로드한 결혼식 {fmt.n(h.totals.exported)}건 · 다운로드한 사진 {fmt.n(h.totals.photos_exported)}장
      </p>
      {st && (
        <div className="mt-4 rounded-2xl bg-raised px-5 py-4 text-sm">
          <p className="font-medium">다음 결혼식에 불러올 보정값</p>
          <p className="mt-1 text-text-2">
            {[...Object.entries(st.values).filter(([k]) => !k.startsWith("cb_")).map(([k, v]) => `${STYLE_LABEL[k] ?? k} ${fmt.signed(v)}`),
              ...(Object.entries(st.values).some(([k, v]) => k.startsWith("cb_") && v) ? ["색 균형 있음"] : [])].join(" · ")}
            <span className="text-text-3"> — ‘{st.title}’ 기준 사진에서 저장</span>
          </p>
          <p className="mt-1 text-xs text-text-3">새 결혼식의 첫 기준 사진에서 ‘지난 보정값 불러오기’로 쓸 수 있어요.</p>
        </div>
      )}
      {h.weddings.length === 0 ? (
        <p className="mt-4 text-sm text-text-3">아직 결혼식이 없어요.</p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-[18px] bg-panel shadow-card">
          <table className="w-full min-w-[620px] text-sm">
            <thead className="text-left text-xs text-text-3">
              <tr className="border-b border-line">
                <th className="px-4 py-2.5 font-normal">결혼식</th><th className="px-3 py-2.5 text-right font-normal">사진</th>
                <th className="px-3 py-2.5 text-right font-normal">장면</th><th className="px-3 py-2.5 text-right font-normal">직접 맞춤</th>
                <th className="px-3 py-2.5 text-right font-normal">다운로드</th><th className="px-3 py-2.5 text-right font-normal">신랑·신부가 고른 사진</th>
                <th className="px-4 py-2.5 text-right font-normal">결제</th>
              </tr>
            </thead>
            <tbody className="tnum">
              {h.weddings.map((w) => (
                <tr key={w.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-2.5">
                    {w.deleted ? <span className="text-text-3">{w.title}</span> : <Link href={`/w/${w.id}`} className="hover:underline">{w.title}</Link>}
                    <span className="ml-2 text-xs text-text-3">{fmt.date(w.created_at)}{w.deleted ? " · 사진 지워짐" : ""}</span>
                  </td>
                  <td className="px-3 py-2.5 text-right">{n(w.photos, "장")}</td>
                  <td className="px-3 py-2.5 text-right">{n(w.zones, "개")}</td>
                  <td className="px-3 py-2.5 text-right">{n(w.fixes, "장")}</td>
                  <td className="px-3 py-2.5 text-right">{n(w.exported_photos, "장")}</td>
                  <td className="px-3 py-2.5 text-right">{w.couple_picks ? `${fmt.n(w.couple_picks)}장` : "—"}</td>
                  <td className="px-4 py-2.5 text-right text-text-2">{w.paid_via ? PAID_LABEL[w.paid_via] ?? w.paid_via : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Row({ k, v, last }: { k: string; v: string; last?: boolean }) {
  return <div className={`flex justify-between gap-4 py-3.5 ${last ? "" : "border-b border-line"}`}><dt className="text-text-3">{k}</dt><dd className="text-right font-medium">{v}</dd></div>;
}
