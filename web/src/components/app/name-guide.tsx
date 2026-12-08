"use client";
// 파일 이름 안내(2026-12-08): 사용 설명서 #names와 업로드 화면 '자세히' 창이 같은 그림·문장을 씀.
// 원본(RAW)과 JPG 이름이 같아야 신랑·신부가 고른 사진의 원본을 라이트룸에서 바로 찾음.
import Link from "next/link";
import { BrandImg } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export const NAME_OK: [string, string][] = [["IMG_6978.CR3", "IMG_6978.JPG"], ["IMG_7012.CR3", "IMG_7012.JPG"]];
export const NAME_BAD: [string, string][] = [["IMG_6978.CR3", "김지수_본식_001.jpg"], ["IMG_7012.CR3", "IMG_7012-편집.jpg"]];

export function FileCard({ ext, desc }: { ext: string; desc: string }) {
  return (
    <div className="flex items-center gap-3.5 rounded-[14px] bg-panel p-3.5 shadow-card">
      <BrandImg name="guide/s01.jpg" alt="" className="h-14 w-[84px] shrink-0 rounded-md" />
      <div className="min-w-0">
        <div className="whitespace-nowrap text-[15px] font-bold tracking-[-0.01em] sm:text-[17px]">
          <em className="rounded bg-[oklch(0.84_0.12_86)] px-[3px] not-italic text-[oklch(0.2_0_0)]">IMG_6978</em>.{ext}
        </div>
        <div className="text-[13px] text-text-2">{desc}</div>
      </div>
    </div>
  );
}

export function NameRows({ ok, title, rows, note }: { ok?: boolean; title: string; rows: [string, string][]; note: string }) {
  return (
    <div className="rounded-[14px] bg-panel px-[18px] py-4 text-[14px]">
      <div className={cn("flex items-center gap-2 text-[15px] font-bold", ok ? "text-success-fg" : "text-danger-fg")}>{title}</div>
      {rows.map(([a, b]) => (
        <div key={a + b} className="flex justify-between gap-3 border-b border-line py-1.5 text-text-2 last-of-type:border-0">
          <code className="font-mono text-[13px]">{a}</code><code className="font-mono text-[13px]">{b}</code>
        </div>
      ))}
      <p className="mt-2 text-text-2">{note}</p>
    </div>
  );
}

export function NameRowsPair({ className }: { className?: string }) {
  return (
    <div className={cn("grid gap-3.5 lg:grid-cols-2", className)}>
      <NameRows ok title="✓ 이렇게 하면 바로 찾아져요" rows={NAME_OK} note="카메라가 붙인 이름 그대로." />
      <NameRows title="✕ 이러면 하나씩 찾아야 해요" rows={NAME_BAD} note="JPG 이름만 바꾸거나, 다른 이름으로 다시 저장한 경우." />
    </div>
  );
}

/** RAW만 찍을 때 · 카메라 두 대일 때 */
export function NameTips() {
  return (
    <>
      <b>RAW로만 찍는다면?</b> 라이트룸에서 JPG로 내보낼 때 &apos;파일 이름 바꾸기&apos;를 끄고 원래 이름으로 내보내세요. 그 JPG를 한톤에 올리면 똑같이 동작해요.<br />
      <b>카메라 두 대로 찍는다면?</b> 두 카메라가 같은 번호(IMG_0001)를 쓰면 이름이 겹쳐요. 촬영 전에 한 대의 <b>카메라 설정 → 파일 이름 앞글자</b>를 바꿔 두세요(예: A_6978, B_6978).
    </>
  );
}

/** 업로드 화면 '자세히': 사용 설명서로 넘어가지 않고 이 내용만 창으로 */
export function NameGuideDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl p-7 sm:max-w-[720px]">
        <DialogHeader>
          <DialogTitle className="text-[22px] font-bold tracking-[-0.02em]">원본(RAW)과 JPG의 파일 이름을 똑같이 두세요</DialogTitle>
          <DialogDescription className="text-[15px] leading-relaxed text-text-2">
            신랑·신부가 사진을 고르면 한톤은 고른 사진의 이름 목록을 드려요. 이 이름이 원본과 같아야 라이트룸에서 붙여 넣기 한 번으로 고른 원본만 걸러져요.
            이름이 다르면 하나하나 눈으로 찾아야 해요.
          </DialogDescription>
        </DialogHeader>
        <div className="grid items-center gap-2 sm:grid-cols-[1fr_56px_1fr] sm:gap-0">
          <FileCard ext="CR3" desc="원본 · 작가님 컴퓨터에 보관" />
          <div className="text-center text-[20px] font-bold text-success-fg sm:text-[24px]">=<small className="ml-1.5 inline text-[11px] font-semibold sm:ml-0 sm:block">이름 같음</small></div>
          <FileCard ext="JPG" desc="한톤에 올리는 파일" />
        </div>
        <NameRowsPair className="lg:grid-cols-2 sm:grid-cols-2" />
        <div className="rounded-[14px] bg-raised px-[18px] py-3.5 text-[14px] leading-relaxed text-text-2 [&_b]:text-text"><NameTips /></div>
        <DialogFooter className="mt-1 items-center sm:justify-between">
          <Link href="/guide#names" target="_blank" className="text-[13px] text-text-2 underline underline-offset-4 hover:text-text">사용 설명서 전체 보기 (새 창)</Link>
          <Button className="h-10 rounded-xl px-5" onClick={() => onOpenChange(false)}>알겠어요</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
