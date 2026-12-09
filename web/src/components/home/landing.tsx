// 소개 페이지(2026-12-08 메인 페이지, 설계 3-2). `/`와 `/about`이 함께 쓰는 서버 부품 — 로그인 정보(useMe)를 쓰지 않고 서버에서 미리 그림.
// 위 메뉴 · ① 첫 화면 · ② 왜 필요한가 · ③ 어떻게 쓰나 · ④ 한톤만의 점 · ⑤ 결과물과 안심 · ⑥ 가격 · ⑦ 자주 묻는 질문 · ⑧ 마지막 버튼 · ⑨ 바닥글.
// 고정 문구는 COPY, 질문은 content/faq.ts에서만. 사진은 public/brand/(아직 없으면 BrandImg가 회색 칸) — 얼굴이 보이는 사진은 ① 전후 비교뿐.
// 시간 약속·결제 문구 금지(test/home.test.ts가 이 폴더 전체를 검사)
import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, CalendarClock, Download, FolderUp, Heart, Image as ImageIcon, Lamp, Layers, ScanFace, ShieldCheck, SlidersHorizontal, Sun, Tag, AppWindow, type LucideIcon } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { BrandImg, Logo } from "@/components/app/bits";
import { ThemeToggle } from "@/components/app/theme";
import { COPY } from "@/lib/api";
import { LIST } from "@/lib/entry";
import { FAQ, HOME_FAQ } from "@/content/faq";
import { Compare } from "./compare";
import { PriceSection } from "./price";
import { SignedOutGuard } from "./signed-out-guard";
import { CONTACT_EMAIL } from "@/lib/contact";

const TITLE = "기준 사진 한 장 보정하면, 결혼식 전체가 같은 톤으로."; // 2026-12-09 대표님: '천 장'이 실제 서비스(최대 2,500장, 기준 사진 방식)와 안 맞음
/** "천 장"처럼 숫자와 단위 사이는 줄이 바뀌지 않는 빈칸(휴대폰에서 "천 / 장"으로 갈리지 않게) */
const NB = "\u00a0";
/** ① 소제목 — 페이지 설명(미리보기)과 같은 문장 */
const SUB = "장면마다 기준 사진 한 장을 평소처럼 보정하고, 40장쯤 직접 맞추세요. 나머지 사진이 그 색과 밝기를 따라가요.";

/** `/`·`/about` 공통 페이지 정보(설계 3-3). 그림 주소의 도메인은 layout.tsx의 metadataBase(WEB_ORIGIN) */
export const homeMetadata: Metadata = {
  title: "한톤 — 결혼식 전체 톤·밝기 맞추기",
  description: SUB,
  openGraph: {
    title: "한톤 — 결혼식 전체 톤·밝기 맞추기",
    description: SUB,
    siteName: "한톤",
    locale: "ko_KR",
    type: "website",
    images: [{ url: "/brand/og.jpg", width: 1200, height: 630, alt: TITLE }],
  },
};

const BOX = "mx-auto w-full max-w-[1200px] px-6";
const H2 = "text-[26px] font-bold leading-[1.25] tracking-[-0.02em] sm:text-[28px]";
const BODY = "text-[16px] leading-relaxed text-text-2";
const BIG_BTN = "h-12 rounded-xl px-6 text-[15px]";
const TEXT_LINK = "text-[15px] font-medium text-text-2 underline-offset-4 hover:text-text hover:underline";

// 아이콘: 한눈에 알아보게(2026-12-09 대표님)
const LIGHTS: [string, string, LucideIcon][] = [
  ["home/light-1.jpg", "신부 대기실 창가", AppWindow],
  ["home/light-2.jpg", "본식 홀 조명", Lamp],
  ["home/light-3.jpg", "야외 햇빛", Sun],
];

const STEP_ICONS: LucideIcon[] = [FolderUp, SlidersHorizontal, Download];
const STEPS: { title: string; body: string; img: string; alt: string }[] = [
  { title: "촬영 폴더 올리기", body: "카메라 JPG를 폴더째 올린 뒤 사진 분석을 시작하면, 같은 빛에서 찍힌 사진끼리 장면으로 묶어요.",
    img: "home/step-upload.jpg", alt: "업로드 화면" },
  { title: "장면마다 기준 사진 보정, 40장쯤 직접 맞추기", body: "장면마다 한 장을 평소처럼 보정하고, 골라 드린 사진 40장쯤을 키보드로 밝기와 색만 맞춰요.",
    img: "home/step-reference.jpg", alt: "기준 사진 보정 화면" },
  { title: "나머지 사진에 적용, 다운로드", body: "맞춘 값을 나머지 사진에 적용하고, 전체를 확인한 뒤 다운로드해요.",
    img: "home/step-download.jpg", alt: "다운로드 화면" },
];

const SAFE: [string, string, LucideIcon][] = [
  ["결과물", COPY.output, ImageIcon],
  ["보관", COPY.retention, CalendarClock],
  ["학습", COPY.noTraining, ShieldCheck],
  ["얼굴", COPY.faces, ScanFace],
];

export function Landing({ signedIn }: { signedIn: boolean }) {
  const faq = HOME_FAQ.map((k) => FAQ.find((f) => f.key === k)).filter((f) => f !== undefined);
  return (
    <div className="min-h-screen bg-page text-text">
      {!signedIn && <SignedOutGuard />}

      {/* 위 메뉴 */}
      <header className="sticky top-0 z-30 border-b border-line bg-page/85 backdrop-blur-md">
        <nav className={`${BOX} flex h-[60px] items-center gap-4 sm:gap-6`} aria-label="주 메뉴">
          <Link href="/" aria-label="한톤 처음 화면" className="mr-1 shrink-0"><Logo /></Link>
          <Link href="/guide" className="hidden items-center gap-1.5 text-[14px] text-text-2 hover:text-text sm:flex"><BookOpen className="size-4" aria-hidden />사용 설명서</Link>
          <a href="#price" className="flex items-center gap-1.5 text-[14px] text-text-2 hover:text-text"><Tag className="hidden size-4 sm:block" aria-hidden />가격</a>
          <span className="flex-1" />
          <div className="flex items-center gap-2.5 sm:gap-4">
            <ThemeToggle />
            {signedIn
              ? <Button variant="outline" className="h-10 rounded-[10px] px-3.5 text-[14px]" render={<Link href={LIST} />} nativeButton={false}>내 결혼식으로</Button>
              : <>
                  <Link href="/login" className="text-[14px] font-medium text-text-2 hover:text-text">로그인</Link>
                  <Button className="h-10 rounded-[10px] px-3.5 text-[14px]" render={<Link href="/login?mode=signup" />} nativeButton={false}>무료로 시작</Button>
                </>}
          </div>
        </nav>
      </header>

      <main>
        {/* ① 첫 화면 */}
        <section className={`${BOX} grid items-center gap-12 pb-20 pt-14 sm:pt-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:gap-16 lg:pb-28`}>
          <div>
            <h1 className="text-[34px] font-bold leading-[1.15] tracking-[-0.03em] sm:text-[40px]">기준 사진 한{NB}장 보정하면,<br />결혼식 전체가 같은{NB}톤으로.</h1>
            <p className="mt-5 max-w-[34em] text-[17px] leading-relaxed text-text-2">{SUB}</p>
            <Cta signedIn={signedIn} className="mt-9" />
          </div>
          <Compare before="login-before.jpg" after="login-after.jpg"
            alt={["찍은 그대로: 사진마다 색과 밝기가 다른 모습", "한톤으로 맞춘 뒤: 같은 톤과 밝기"]}
            labels={["찍은 그대로", "한톤으로 맞춘 뒤"]} />
        </section>

        {/* ② 왜 필요한가 */}
        <section className="bg-bg py-20 lg:py-24">
          <div className={BOX}>
            <h2 className={H2}>한 결혼식 안에서도 빛은 계속 바뀌어요.</h2>
            <p className={`mt-4 max-w-[46em] ${BODY}`}>
              신부 대기실 창가, 본식 홀 조명, 야외 햇빛처럼 장소마다 빛이 달라서 사진마다 색과 밝기가 달라요.{" "}<br className="max-sm:hidden" />
              천{NB}장 넘는 사진을 한 톤으로 맞추는 데 손이 많이 가요.
            </p>
            <ul className="mt-10 grid grid-cols-3 gap-3 sm:gap-5">
              {LIGHTS.map(([img, label, I]) => (
                <li key={img}>
                  <BrandImg name={img} alt={label} className="aspect-[3/2] w-full rounded-[12px] sm:rounded-[14px]" />
                  <p className="mt-2.5 flex items-center gap-1.5 text-[13px] text-text-2 sm:text-[14px]"><I className="hidden size-4 shrink-0 sm:block" aria-hidden />{label}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ③ 어떻게 쓰나 */}
        <section className={`${BOX} py-20 lg:py-24`}>
          <h2 className={H2}>이렇게 써요</h2>
          <ol className="mt-10 grid gap-10 md:grid-cols-3 md:gap-6">
            {STEPS.map((s, i) => {
              const I = STEP_ICONS[i];
              return (
              <li key={s.img}>
                <BrandImg name={s.img} alt={s.alt} className="aspect-[16/10] w-full rounded-[14px] border border-line" />
                <p className="mt-5 flex items-center gap-2.5 text-[13px] font-semibold text-text-3 tnum">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-raised text-text" aria-hidden><I className="size-5" /></span>{i + 1}단계
                </p>
                <h3 className="mt-1 text-[18px] font-semibold leading-snug">{s.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-text-2">{s.body}</p>
              </li>
              );
            })}
          </ol>
          <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-2">
            <Link href="/guide" className="text-[15px] font-semibold text-text underline-offset-4 hover:underline">사용 설명서 자세히 보기 →</Link>
            <p className="text-[14px] text-text-3">보정 작업은 컴퓨터에서 해요.</p>
          </div>
        </section>

        {/* ④ 한톤만의 점 */}
        <section className="bg-bg py-20 lg:py-24">
          <div className={`${BOX} grid gap-5 lg:grid-cols-2`}>
            <article className="flex flex-col rounded-[18px] bg-panel p-6 shadow-card sm:p-8">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-raised text-text mb-4" aria-hidden><Layers className="size-5" /></span>
              <h2 className="text-[22px] font-bold leading-[1.3] tracking-[-0.02em]">{COPY.edge.replace("수천 장", `수천${NB}장`)}</h2>
              <p className={`mt-3 ${BODY}`}>
                라이트룸 프리셋처럼 모든 사진에 같은 값을 한 번에 덮지 않아요.
                작가님이 이 결혼식에서 보정한 기준 사진과 직접 맞춘 사진을 보고, 같은 장면의 나머지 사진이 그 색과 밝기를 따라가요.
              </p>
              <div className="mt-auto grid grid-cols-[minmax(0,3fr)_auto_minmax(0,1fr)] items-center gap-3 pt-8">
                <figure>
                  <BrandImg name="home/light-2.jpg" alt="기준 사진" className="aspect-[3/2] w-full rounded-[12px]" />
                  <figcaption className="mt-2 text-[13px] text-text-2">기준 사진</figcaption>
                </figure>
                <span aria-hidden className="pb-7 text-[18px] text-text-3">→</span>
                <figure>
                  <div className="grid gap-2">
                    {["home/same-1.jpg", "home/same-2.jpg", "home/same-3.jpg"].map((n) => (
                      <BrandImg key={n} name={n} alt="같은 장면 사진" className="aspect-[3/2] w-full rounded-[8px]" />
                    ))}
                  </div>
                  <figcaption className="mt-2 text-[13px] text-text-2">같은 장면</figcaption>
                </figure>
              </div>
            </article>
            <article className="flex flex-col rounded-[18px] bg-panel p-6 shadow-card sm:flex-row sm:gap-8 sm:p-8">
              <div className="min-w-0 flex-1">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-raised text-text mb-4" aria-hidden><Heart className="size-5" /></span>
                <h2 className="text-[22px] font-bold leading-[1.3] tracking-[-0.02em]">신랑·신부 셀렉 링크</h2>
                <p className={`mt-3 ${BODY}`}>
                  링크와 비밀번호 4자리만 보내면 신랑·신부가 휴대폰에서 사진을 보고 하트로 골라요. 가입은 필요 없어요.
                </p>
                <p className={`mt-3 ${BODY}`}>
                  고른 사진 이름을 복사해 라이트룸 텍스트 필터를 &apos;파일 이름 · 포함&apos;으로 바꾸고 붙여 넣으면 원본이 걸러져요.
                </p>
                <Link href="/guide#lr" className="mt-4 inline-block text-[15px] font-medium text-text underline-offset-4 hover:underline">라이트룸에서 원본 찾는 법 →</Link>
              </div>
              <BrandImg name="home/select-phone.jpg" alt="신랑·신부가 휴대폰에서 사진을 고르는 화면"
                className="mx-auto mt-8 aspect-[390/844] w-[180px] shrink-0 rounded-[22px] border border-line sm:mt-0 sm:self-center" />
            </article>
          </div>
        </section>

        {/* ⑤ 결과물과 안심 */}
        <section className={`${BOX} py-20 lg:py-24`}>
          <h2 className={H2}>받는 것과 사진 보관</h2>
          <dl className="mt-8 grid gap-x-10 gap-y-6 sm:grid-cols-2">
            {SAFE.map(([k, v, I]) => (
              <div key={k} className="border-t border-line pt-4">
                <dt className="flex items-center gap-1.5 text-[13px] font-semibold text-text-3"><I className="size-4" aria-hidden />{k}</dt>
                <dd className="mt-1.5 text-[16px] leading-relaxed text-text">{v}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* ⑥ 가격 */}
        <div className="bg-bg py-20 lg:py-24">
          <div className={BOX}><PriceSection /></div>
        </div>

        {/* ⑦ 자주 묻는 질문 — 설명서(/guide#faq)와 같은 문장, 같은 모양 */}
        <section className={`${BOX} py-20 lg:py-24`}>
          <h2 className={H2}>자주 묻는 질문</h2>
          <div className="mt-6 max-w-[860px]">
            {faq.map(({ key, q, a }, i) => (
              <details key={key} open={i === 0} className="group border-b border-line py-4">
                <summary className="flex cursor-pointer list-none justify-between gap-4 text-[16px] font-semibold [&::-webkit-details-marker]:hidden">
                  {q}<span className="text-[20px] font-normal leading-none text-text-3 group-open:hidden" aria-hidden>+</span><span className="hidden text-[20px] font-normal leading-none text-text-3 group-open:inline" aria-hidden>−</span>
                </summary>
                <p className="mt-2.5 max-w-[66ch] text-[15px] leading-relaxed text-text-2">{a}</p>
              </details>
            ))}
          </div>
          <Link href="/guide#faq" className="mt-6 inline-block text-[15px] font-medium text-text-2 underline-offset-4 hover:text-text hover:underline">사용 설명서의 질문 모두 보기 →</Link>
        </section>

        {/* ⑧ 마지막 버튼 */}
        <section className="border-t border-line bg-bg py-20 lg:py-24">
          <div className={`${BOX} flex flex-col items-center text-center`}>
            <h2 className="text-[28px] font-bold leading-[1.2] tracking-[-0.03em] sm:text-[34px]">다음 결혼식, 한 톤으로 맞춰 보세요.</h2>
            <Cta signedIn={signedIn} center className="mt-8" />
          </div>
        </section>
      </main>

      {/* ⑨ 바닥글 */}
      <footer className="border-t border-line">
        <div className={`${BOX} flex flex-col gap-4 py-10 text-[13px] text-text-2 md:flex-row md:items-center md:justify-between`}>
          <nav aria-label="바닥 메뉴" className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link href="/terms" className="hover:text-text">이용 약관</Link>
            <Link href="/privacy" className="hover:text-text">개인정보 처리방침</Link>
            <Link href="/guide" className="hover:text-text">사용 설명서</Link>
            <span>문의 {CONTACT_EMAIL}</span>
          </nav>
          <p className="text-text-3">{COPY.trialFree}</p>
        </div>
      </footer>
    </div>
  );
}

/** ①·⑧ 버튼 묶음. 로그인한 작가(`/about`)에게는 결혼식 목록으로 가는 버튼 하나 */
function Cta({ signedIn, center = false, className }: { signedIn: boolean; center?: boolean; className?: string }) {
  const box = cn("flex flex-col", center ? "items-center" : "items-start", className);
  if (signedIn) {
    return <div className={box}><Button className={BIG_BTN} render={<Link href={LIST} />} nativeButton={false}>내 결혼식으로</Button></div>;
  }
  return (
    <div className={box}>
      <div className={cn("flex flex-wrap items-center gap-x-6 gap-y-3", center && "justify-center")}>
        <Button className={BIG_BTN} render={<Link href="/login?mode=signup" />} nativeButton={false}>무료로 시작</Button>
        <Link href="/try" className={TEXT_LINK}>가입 없이 10장 해 보기 →</Link>
      </div>
      <p className="mt-3 text-[13px] text-text-3">{COPY.trial}</p>
    </div>
  );
}
