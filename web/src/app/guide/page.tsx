"use client";
// 사용 설명서(2026-12-08 개편, 설계 3-4·4절). 시안 guide.html을 옮김. 로그인 없이 열림(useMe 쓰지 않음).
// ★ 파일 이름(#names)과 ★ 셀렉 사진 원본 찾기(#lr)를 크게: 원본(RAW)과 JPG 이름이 같아야 신랑·신부가 고른 사진의 원본을 라이트룸에서 바로 찾음.
// 사진은 web/public/brand/guide/s01~s13.jpg(사진 자리/README.md). 없으면 같은 크기의 무채색 칸.
import { Camera, Heart, Upload, Zap } from "lucide-react";
import { OuterShell } from "@/components/app/outer-shell";
import { BrandImg } from "@/components/app/bits";
import { SHORTCUTS } from "@/components/app/work-shell";
import { COPY } from "@/lib/api";
import { cn } from "@/lib/utils";

const TOC: [string, string, string, boolean?][] = [
  ["overview", "·", "한눈에 보기"], ["names", "★", "꼭 먼저: 파일 이름", true],
  ["s1", "1", "업로드"], ["s2", "2", "사진 분석"], ["s3", "3", "기준 사진"], ["s4", "4", "직접 맞추기"],
  ["s5", "5", "전체 확인"], ["s6", "6", "필터"], ["s7", "7", "다운로드"], ["s8", "8", "신랑·신부 셀렉"],
  ["lr", "★", "셀렉 사진 원본 찾기", true], ["faq", "?", "자주 묻는 질문"],
];

const FLOW: [string, string, string, string, string][] = [
  ["s1", "1", "업로드", "촬영 폴더를 끌어다 놓기", "약 5분"],
  ["s3", "2·3", "기준 사진", "장면마다 한 장 보정", "장면당 1~2분"],
  ["s4", "4", "직접 맞추기", "40장 밝기·색만", "약 5분"],
  ["s5", "5", "전체 확인", "훑어보고 제외하기", "약 3분"],
  ["s6", "6", "필터", "색감 고르기", "1분"],
  ["s7", "7·8", "다운로드·셀렉", "받고, 신랑·신부에게 보내기", "1분"],
];

// 노란 강조(★ 상자) — 무채색 규칙 밖의 강조색
const HL = "bg-[oklch(0.975_0.035_88)] dark:bg-[oklch(0.24_0.03_88)] border-[oklch(0.84_0.12_86)] dark:border-[oklch(0.52_0.09_86)]";
const MINI = "overflow-hidden rounded-[14px] bg-[oklch(0.17_0_0)] text-[11px] text-[oklch(0.93_0_0)] shadow-card";

function K({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="mx-px inline-block min-w-[26px] rounded-md border border-b-2 border-line-strong bg-panel px-[7px] py-0.5 text-center font-sans text-[12.5px] font-semibold text-text">
      {children}
    </kbd>
  );
}

function Img({ s, className }: { s: number; className?: string }) {
  return <BrandImg name={`guide/s${String(s).padStart(2, "0")}.jpg`} alt="" className={className} />;
}

function Section({ id, step, title, children, first }: { id: string; step?: string; title?: React.ReactNode; children: React.ReactNode; first?: boolean }) {
  return (
    <section id={id} className={cn("scroll-mt-20", first ? "" : "pt-[72px]")}>
      {step && <p className="text-[13px] font-semibold text-text-3">{step}</p>}
      {title && <h2 className="mt-1 text-[26px] font-bold leading-tight tracking-[-0.025em] sm:text-[30px]">{title}</h2>}
      {children}
    </section>
  );
}

function Body({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("mt-3 max-w-[64ch] text-[16px] leading-relaxed text-text-2 [&_b]:text-text", className)}>{children}</p>;
}

function Steps({ items }: { items: [React.ReactNode, React.ReactNode?][] }) {
  return (
    <ol className="mt-[18px] grid gap-3">
      {items.map(([main, sub], i) => (
        <li key={i} className="grid grid-cols-[30px_1fr] gap-3 text-[16px] leading-relaxed">
          <span className="mt-px grid size-[26px] place-items-center rounded-full bg-primary text-[13px] font-bold text-primary-foreground">{i + 1}</span>
          <div className="[&_b]:font-semibold">{main}{sub && <span className="block text-[14.5px] text-text-2">{sub}</span>}</div>
        </li>
      ))}
    </ol>
  );
}

function Tip({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("mt-5 rounded-[14px] bg-raised px-[18px] py-3.5 text-[14.5px] leading-relaxed text-text-2 [&_b]:text-text", className)}>{children}</div>;
}

function Two({ children }: { children: React.ReactNode }) {
  return <div className="mt-2 grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">{children}</div>;
}

function MiniBar({ tabs, on }: { tabs: string[]; on: number }) {
  return (
    <div className="flex h-[30px] items-center gap-2 border-b border-white/15 px-2.5">
      <b>한톤</b>
      <div className="mx-auto flex gap-0.5 rounded-[7px] bg-white/10 p-0.5">
        {tabs.map((t, i) => <span key={t} className={cn("rounded-[5px] px-[7px] py-0.5 text-[10px]", i === on ? "bg-white/25 text-white" : "text-white/55")}>{t}</span>)}
      </div>
    </div>
  );
}

function Callout({ n, className }: { n: number; className: string }) {
  return <span className={cn("absolute grid size-5 place-items-center rounded-full bg-[oklch(0.9_0.18_95)] text-[11px] font-bold text-[oklch(0.2_0_0)] shadow-[0_2px_6px_rgba(0,0,0,.35)]", className)} aria-hidden>{n}</span>;
}

function Badge({ children, tone }: { children: React.ReactNode; tone?: "warn" | "dim" }) {
  return <span className={cn("justify-self-start rounded-md bg-[oklch(0.22_0_0)] px-2 py-0.5 text-[11.5px] font-bold text-white", tone === "warn" && "text-[oklch(0.88_0.15_90)]", tone === "dim" && "opacity-60")}>{children}</span>;
}

export default function GuidePage() {
  const fixKeys = SHORTCUTS.find((g) => g.group === "직접 맞추기")?.items ?? [];
  const space = SHORTCUTS[0].items.find(([k]) => k[0] === "Space");
  return (
    <OuterShell active="guide" width="wide">
      <div className="grid gap-14 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="sticky top-[84px] hidden self-start pt-12 text-[14px] lg:block" aria-label="차례">
          <p className="mb-2.5 text-[12px] font-semibold text-text-3">차례</p>
          {TOC.map(([id, n, label, star]) => (
            <a key={id} href={`#${id}`}
              className={cn("flex gap-2.5 rounded-lg px-2.5 py-1.5 transition-colors", star ? cn("font-semibold text-text", HL.split(" ").filter((c) => c.includes("bg-")).join(" ")) : "text-text-2 hover:bg-raised hover:text-text")}>
              <b className="w-[18px] font-semibold text-text-3">{n}</b>{label}
            </a>
          ))}
        </aside>

        <div className="min-w-0 pb-[120px] pt-12">
          {/* 한눈에 보기 */}
          <Section id="overview" first>
            <p className="text-[13px] font-semibold text-text-3">한톤 사용 설명서</p>
            <h1 className="mt-1 text-[34px] font-bold leading-[1.15] tracking-[-0.035em] sm:text-[44px]">결혼식 한 건,<br />처음부터 끝까지 따라 해 보기</h1>
            <p className="mt-3.5 max-w-[62ch] text-[18px] leading-relaxed text-text-2">
              한톤은 결혼식 사진 천여 장의 색과 밝기를 한 톤으로 맞춰 줘요. 작가님은 <b className="text-text">장면마다 한 장</b>, 그리고 <b className="text-text">40장쯤만</b> 직접 맞추면 돼요. 처음이라면 30분, 익숙해지면 10분이면 끝나요.
            </p>
            <div className="mt-9 grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
              {FLOW.map(([href, n, name, desc, time]) => (
                <a key={name} href={`#${href}`} className="block rounded-2xl border border-line bg-bg px-3.5 py-4 transition-colors hover:border-line-strong">
                  <i className="text-[12px] font-bold not-italic text-text-3">{n}</i>
                  <b className="mt-1 block text-[15px]">{name}</b>
                  <span className="mt-1 block text-[12.5px] leading-snug text-text-2">{desc}</span>
                  <span className="mt-2.5 block text-[11.5px] text-text-3">{time}</span>
                </a>
              ))}
            </div>
          </Section>

          {/* ★ 파일 이름 */}
          <Section id="names">
            <div className={cn("mt-7 rounded-[22px] border-[1.5px] p-[18px] sm:p-8", HL)}>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary px-2.5 py-1 text-[13px] font-bold text-primary-foreground">★ 시작하기 전에 꼭</span>
              <h2 className="mt-3 text-[26px] font-bold leading-tight tracking-[-0.025em] sm:text-[30px]">원본(RAW)과 JPG의 파일 이름을{" "}<br className="max-sm:hidden" />똑같이 두세요</h2>
              <Body className="text-text">
                한톤에는 카메라가 만든 <b>JPG</b>를 올려요. 나중에 신랑·신부가 사진을 고르면, 한톤은 고른 사진의 <b>이름 목록</b>을 드려요. 이 이름이 원본과 같아야 <b>라이트룸에서 붙여 넣기 한 번으로</b> 고른 원본만 바로 걸러져요. 이름이 다르면 수십 장을 하나하나 눈으로 찾아야 해요.
              </Body>

              <div className="mt-6 grid items-center gap-2 sm:grid-cols-[1fr_70px_1fr] sm:gap-0">
                <FileCard ext="CR3" desc="원본 · 작가님 컴퓨터에 보관" />
                <div className="text-center text-[20px] font-bold text-success-fg sm:text-[28px]">=<small className="ml-1.5 inline text-[11px] font-semibold sm:ml-0 sm:block">이름 같음</small></div>
                <FileCard ext="JPG" desc="한톤에 올리는 파일" />
              </div>

              <div className="mt-[30px] grid grid-cols-2 gap-y-5 lg:grid-cols-4">
                {([[Camera, "RAW+JPG로 촬영", "카메라가 같은 이름으로 두 파일을 만들어요."], [Upload, "JPG만 한톤에", "이름은 바꾸지 말고 폴더째 올려요."],
                  [Heart, "신랑·신부가 셀렉", "하트를 눌러 고르고 \"다 골랐어요\"."], [Zap, "원본 바로 찾기", "이름 목록을 라이트룸에 붙여 넣으면 끝."]] as const).map(([Icon, t, d], i) => (
                  <div key={t} className="relative pr-3.5 text-[13.5px] leading-normal text-text-2">
                    <span className="grid size-10 place-items-center rounded-xl bg-panel shadow-card"><Icon className="size-[18px] text-text" /></span>
                    <b className="mb-0.5 mt-2 block text-[14.5px] text-text">{t}</b>{d}
                    {i < 3 && <span className="absolute right-1 top-2.5 hidden text-[16px] text-text-3 lg:block" aria-hidden>→</span>}
                  </div>
                ))}
              </div>

              <div className="mt-[26px] grid gap-3.5 lg:grid-cols-2">
                <NameRows ok title="✓ 이렇게 하면 바로 찾아져요" rows={[["IMG_6978.CR3", "IMG_6978.JPG"], ["IMG_7012.CR3", "IMG_7012.JPG"]]} note="카메라가 붙인 이름 그대로." />
                <NameRows title="✕ 이러면 하나씩 찾아야 해요" rows={[["IMG_6978.CR3", "김지수_본식_001.jpg"], ["IMG_7012.CR3", "IMG_7012-편집.jpg"]]} note="JPG 이름만 바꾸거나, 다른 이름으로 다시 저장한 경우." />
              </div>
              <Tip className="bg-panel">
                <b>RAW로만 찍는다면?</b> 라이트룸에서 JPG로 내보낼 때 &apos;파일 이름 바꾸기&apos;를 끄고 원래 이름으로 내보내세요. 그 JPG를 한톤에 올리면 똑같이 동작해요.<br />
                <b>카메라 두 대로 찍는다면?</b> 두 카메라가 같은 번호(IMG_0001)를 쓰면 이름이 겹쳐요. 촬영 전에 한 대의 <b>카메라 설정 → 파일 이름 앞글자</b>를 바꿔 두세요(예: A_6978, B_6978).
              </Tip>
            </div>
          </Section>

          {/* 1 업로드 */}
          <Section id="s1" step="1단계" title="업로드: 촬영 폴더를 끌어다 놓기">
            <Two>
              <div>
                <Steps items={[
                  [<>결혼식 목록에서 <b>+ 새 결혼식</b>을 눌러요.</>, "이름은 알아보기 쉬우면 돼요. 예: 12/6 김지수·박도윤 본식"],
                  [<>촬영 폴더를 화면에 <b>끌어다 놓아요.</b></>, "JPG만 골라서 올라가요. RAW는 올라가지 않아요."],
                  [<>다 올라가면 <b>분석 시작</b>을 눌러요.</>, "올리는 동안은 이 창을 열어 두세요."],
                ]} />
                <Tip><b>중간에 끊겼다면?</b> 같은 폴더를 다시 끌어다 놓으면 이미 올라간 사진은 건너뛰고 나머지만 올라가요.</Tip>
              </div>
              <div className="rounded-2xl border-2 border-dashed border-line-strong bg-bg p-[30px] text-center">
                <span className="inline-flex items-center gap-2.5 rounded-[10px] bg-panel px-3.5 py-2.5 text-[14px] font-semibold shadow-card">📁 20261206_본식 <span className="font-normal text-text-3">· JPG 1,342장</span></span>
                <p className="mt-4 text-[15px] font-semibold">촬영 폴더를 이 화면에 끌어다 놓으세요</p>
                <div className="mx-auto mt-[18px] max-w-[300px] text-left text-[13px] text-text-2">
                  올리는 중 · 832 / 1,342장 · 약 2분 남음
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full w-[62%] bg-text" /></div>
                </div>
              </div>
            </Two>
          </Section>

          {/* 2 사진 분석 */}
          <Section id="s2" step="2단계" title="사진 분석: 기다리는 동안 창을 닫아도 돼요">
            <Body>한톤이 사진을 살펴보고 <b>같은 빛에서 찍힌 사진끼리 &apos;장면&apos;으로 묶어요.</b> 신부 대기실, 본식 홀, 야외처럼요. 보통 5~15분 걸리고, 창을 닫아도 계속돼요. 결혼식 목록에서 진행 상황을 볼 수 있어요.</Body>
            <div className="mt-5 grid grid-cols-2 gap-3 rounded-[18px] bg-panel p-5 text-[13px] shadow-card sm:grid-cols-4">
              <div><b className="text-success-fg">✓</b> 사진 받기</div>
              <div><b className="text-success-fg">✓</b> 사진 밝기 재기</div>
              <div><b>●</b> 장면 나누기 · 62%</div>
              <div className="text-text-3">○ 얼굴과 흔들림 살펴보기</div>
            </div>
          </Section>

          {/* 3 기준 사진 */}
          <Section id="s3" step="3단계" title="기준 사진: 장면마다 한 장만 평소처럼">
            <Two>
              <div>
                <Body>장면마다 한톤이 <b>빛이 가장 대표적인 사진</b>을 골라 둬요. 그 사진을 라이트룸에서 하듯 보정하면, 같은 장면의 나머지 사진이 모두 <b>이 사진의 색과 밝기를 따라가요.</b></Body>
                <Steps items={[
                  ["왼쪽에서 장면을 골라요.", "① 장면 목록 · 끝난 장면엔 ✓"],
                  ["오른쪽 슬라이더로 보정해요.", <>② 노출·색온도·틴트·대비… <K>↑</K><K>↓</K>로 고르고 <K>←</K><K>→</K>로 조정</>],
                  ["흰 드레스나 벽을 찍어 색을 맞출 수 있어요.", <>③ <b>흰색 찍기</b> 버튼(<K>W</K>)</>],
                  [<b key="b">저장하고 다음 장면 →</b>, "④ 모든 장면이 끝나면 다음 단계로"],
                ]} />
                <Tip><b>더 나은 사진이 있으면</b> &apos;다른 사진을 기준으로 바꾸기&apos;로 바꿀 수 있어요. 지난 결혼식에 쓴 값은 <b>지난 보정값 불러오기</b>로 가져와요.</Tip>
              </div>
              <div className="relative">
                <div className={MINI}>
                  <MiniBar tabs={["업로드", "기준 사진", "직접 맞추기", "전체 확인", "필터", "다운로드"]} on={1} />
                  <div className="grid h-[230px] grid-cols-[96px_1fr_104px]">
                    <div className="border-r border-white/15 p-2">
                      {[["oklch(0.8 0.1 75)", "신부 대기실 ✓"], ["oklch(0.75 0.11 255)", "본식 홀"], ["oklch(0.77 0.1 320)", "폐백·연회"], ["oklch(0.8 0.1 160)", "야외 스냅"]].map(([c, n], i) => (
                        <div key={n} className={cn("flex items-center gap-1.5 rounded-[5px] px-1.5 py-1 text-[10px]", i === 1 && "bg-white/20")}>
                          <span className="size-1.5 rounded-full" style={{ background: c }} />{n}
                        </div>
                      ))}
                    </div>
                    <div className="grid place-items-center bg-[oklch(0.21_0_0)] p-2.5"><Img s={2} className="aspect-[3/2] w-full rounded-[3px]" /></div>
                    <div className="border-l border-white/15 p-2">
                      {[["노출", 60], ["색온도", 46], ["틴트", 54], ["대비", 55], ["하이라이트", 33]].map(([n, k]) => (
                        <div key={n} className="my-1.5">{n}<div className="relative mt-1 h-0.5 rounded-sm bg-white/35"><span className="absolute -top-[3px] size-2 rounded-full bg-current" style={{ left: `${k}%` }} /></div></div>
                      ))}
                      <div className="mt-2.5 rounded bg-white/20 p-1 text-center">흰색 찍기</div>
                      <div className="mt-1 rounded bg-[oklch(0.93_0_0)] p-1 text-center font-bold text-black">저장하고 다음 →</div>
                    </div>
                  </div>
                </div>
                <Callout n={1} className="left-[42px] top-[58px]" /><Callout n={2} className="right-[94px] top-[58px]" />
                <Callout n={3} className="right-[94px] top-[212px]" /><Callout n={4} className="right-1.5 top-[238px]" />
              </div>
            </Two>
          </Section>

          {/* 4 직접 맞추기 */}
          <Section id="s4" step="4단계" title="직접 맞추기: 40장을 키보드로 빠르게">
            <Two>
              <div>
                <Body>한톤이 고른 40장쯤을 한 장씩 보여 드려요. 옆의 <b>기준 사진과 같은 톤·밝기로 보이게</b> 밝기와 색만 맞추고 <K>Enter</K>. 그대로 좋으면 바로 <K>Enter</K>. 한톤이 이 40장에서 작가님 눈을 배워 나머지 전체에 적용해요.</Body>
                <table className="mt-4 w-full border-collapse text-[14.5px]">
                  <tbody>
                    {[...fixKeys, ...(space ? [space] : [])].map(([keys, desc]) => (
                      <tr key={desc} className="border-b border-line">
                        <td className="w-[150px] whitespace-nowrap px-1 py-2">{keys.map((k) => <K key={k}>{k}</K>)}{keys[0] === "Shift" && <span className="text-text-2"> + 위 키</span>}{keys[0] === "Space" && <span className="text-text-2"> 누르고 있기</span>}</td>
                        <td className="px-1 py-2 text-text-2">{desc.replace(/^누른 채 위 키 → /, "").replace(/^누르는 동안 /, "")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Tip>40장을 마치면 <b>나머지 사진에 적용</b>을 눌러요. 직접 맞춘 사진은 나중에 다시 적용해도 <b>바뀌지 않아요.</b></Tip>
              </div>
              <div className={MINI}>
                <MiniBar tabs={["기준 사진", "직접 맞추기 12/40", "전체 확인"]} on={1} />
                <div className="grid grid-cols-2 gap-1.5 bg-[oklch(0.21_0_0)] p-2.5">
                  <div><Img s={3} className="aspect-square w-full rounded-[3px]" /><div className="mt-1 text-white/60">기준 사진</div></div>
                  <div><Img s={4} className="aspect-square w-full rounded-[3px] brightness-90" /><div className="mt-1 text-white/60">12번째 · 밝기 +0.30 · 색온도 −150K</div></div>
                </div>
                <div className="flex gap-[3px] border-t border-white/15 px-2 py-1.5">
                  {[5, 6, 4, 7, 8, 9].map((s) => <Img key={s} s={s} className={cn("h-[30px] w-11 rounded-[2px]", s === 4 ? "outline outline-[1.5px] outline-white" : "opacity-80")} />)}
                </div>
              </div>
            </Two>
          </Section>

          {/* 5 전체 확인 */}
          <Section id="s5" step="5단계" title="전체 확인: 훑어보고, 이상한 사진만 따로 조정하기">
            <Two>
              <div>
                <Body>적용된 결과를 장면별로 한눈에 봐요. 사진 왼쪽 위 작은 글자가 상태예요.</Body>
                <div className="mt-[18px] grid gap-2">
                  {([["기준", undefined, "그 장면의 기준 사진"], ["맞춤", undefined, "작가님이 직접 맞춘 사진(다시 적용해도 그대로)"],
                    ["흔들림?", "warn", "흔들린 것 같은 사진 — 직접 보고 판단해 주세요"], ["제외됨", "dim", "다운로드에서 빠지는 사진(흐리게 보여요)"]] as const).map(([b, tone, d]) => (
                    <div key={b} className="grid grid-cols-[74px_1fr] items-center gap-3 text-[14.5px] text-text-2"><Badge tone={tone}>{b}</Badge>{d}</div>
                  ))}
                </div>
                <Tip>마음에 안 드는 사진을 누르면 오른쪽 <b>이 사진만 따로 조정</b>에서 고칠 수 있어요. 다른 사진에는 영향이 없어요.</Tip>
              </div>
              <div className={MINI}>
                <MiniBar tabs={["직접 맞추기", "전체 확인", "필터"]} on={1} />
                <div className="px-2 pt-2 font-bold">● 본식 홀 <span className="font-normal text-white/55">512장</span></div>
                <div className="grid grid-cols-4 gap-1 p-2">
                  {([[5, "맞춤"], [3, "기준"], [2], [6, "흔들림?"], [4, "맞춤"], [7], [8, "제외됨"], [9]] as [number, string?][]).map(([s, b]) => (
                    <div key={s} className={cn("relative aspect-[3/2]", b === "제외됨" && "opacity-35")}>
                      <Img s={s} className="size-full rounded-[3px]" />
                      {b && <span className={cn("absolute left-[3px] top-[3px] rounded-[3px] bg-black/60 px-1 py-px text-[8.5px] font-bold text-white", b === "흔들림?" && "text-[oklch(0.88_0.15_90)]")}>{b}</span>}
                    </div>
                  ))}
                </div>
              </div>
            </Two>
          </Section>

          {/* 6 필터 */}
          <Section id="s6" step="6단계" title="필터: 고객에게 보낼 색감 고르기">
            <Body>&apos;봄날 필름&apos;, &apos;몽환 글로우&apos;처럼 준비된 색감 중 하나를 고르고 세기를 조절해요. 색감 없이 톤만 맞춘 결과를 원하면 <b>필터 없음</b>을 고르세요. <K>↑</K><K>↓</K>로 넘겨 보며 비교할 수 있어요.</Body>
          </Section>

          {/* 7 다운로드 */}
          <Section id="s7" step="7단계" title="다운로드: 결제는 받을 때만">
            <Two>
              <Steps items={[
                ["보정 전후를 마지막으로 확인해요."],
                ["결제 방식을 골라요.", "이 결혼식만 14,900원 · 30일 무제한 39,000원(자동으로 다시 결제되지 않아요)"],
                [<><b>결제하고 다운로드</b>를 누르면 파일을 만들어 ZIP으로 드려요.</>, COPY.output],
              ]} />
              <Tip className="mt-0 lg:mt-[18px]">
                <b>{COPY.trial}</b><br />{COPY.noPay}<br /><br />{COPY.retention} 날짜는 결혼식 목록에 나와요.
              </Tip>
            </Two>
          </Section>

          {/* 8 신랑·신부 셀렉 */}
          <Section id="s8" step="8단계" title="신랑·신부 셀렉: 링크 하나로 고르게 하기">
            <Two>
              <div>
                <Steps items={[
                  [<>다운로드 화면 아래 <b>신랑·신부에게 보내기</b>에서 <b>고를 장수</b>를 정해요.</>, "예: 앨범에 들어갈 30장"],
                  [<><b>링크 만들기</b> → <b>보낼 문장 복사</b> → 카카오톡으로 보내요.</>, "링크와 비밀번호 4자리가 함께 복사돼요."],
                  [<>신랑·신부는 휴대폰으로 열고 마음에 드는 사진에 <b>♥</b>, 고쳐 줬으면 하는 점은 <b>메모</b>로 남겨요.</>],
                  [<>다 고르면 신랑·신부가 <b>다 골랐어요</b>를 눌러요.</>, "작가님 결혼식 목록에 \"신랑·신부 셀렉 완료 · 30장\"이 떠요."],
                ]} />
                <Tip>신랑·신부가 다시 고치고 싶어 하면 <b>셀렉 다시 열기</b>를 누르세요.</Tip>
              </div>
              <div className="mx-auto w-[230px] rounded-[34px] bg-[oklch(0.17_0_0)] p-2 shadow-card">
                <div className="overflow-hidden rounded-[27px] bg-page pb-2">
                  <div className="px-3 pb-1.5 pt-[30px] text-[15px] font-bold">지수 ♥ 도윤 결혼식</div>
                  <div className="mx-3 mb-2 flex justify-between rounded-[10px] bg-raised px-2.5 py-[7px] text-[11.5px]"><span>고른 사진</span><b>12 / 30장</b></div>
                  <div className="grid grid-cols-2 gap-0.5 px-0.5">
                    {[[1, true], [10, false], [11, true], [12, false]].map(([s, h]) => (
                      <div key={s as number} className="relative aspect-square">
                        <Img s={s as number} className="block size-full" />
                        {h && <Heart className="absolute right-1.5 top-1.5 size-3.5 fill-[#ff375f] text-[#ff375f] drop-shadow" aria-hidden />}
                      </div>
                    ))}
                  </div>
                  <div className="mx-3 mt-2 grid h-[34px] place-items-center rounded-[10px] bg-primary text-[12.5px] font-bold text-primary-foreground">다 골랐어요</div>
                </div>
              </div>
            </Two>
          </Section>

          {/* ★ 라이트룸 */}
          <Section id="lr">
            <div className={cn("mt-7 rounded-[22px] border-[1.5px] p-[18px] sm:p-8", HL)}>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary px-2.5 py-1 text-[13px] font-bold text-primary-foreground">★ 이름이 같아서 가능한 일</span>
              <h2 className="mt-3 text-[26px] font-bold leading-tight tracking-[-0.025em] sm:text-[30px]">셀렉한 사진의 원본,{" "}<br className="max-sm:hidden" />라이트룸에서 10초 만에 찾기</h2>
              <Body className="text-text">JPG와 원본의 이름이 같으면(<a href="#names" className="underline underline-offset-4">위 ★ 참고</a>), 셀렉 목록을 붙여 넣기만 해도 원본이 걸러져요. 그대로 골라서 정밀 보정을 시작하세요.</Body>
              <div className="mt-6 grid gap-4 lg:grid-cols-2">
                <LrCard n={1} title="한톤에서 이름 복사">
                  <div className="flex flex-wrap gap-2">
                    <span className="rounded-[9px] bg-primary px-3 py-2 text-[13px] font-semibold text-primary-foreground">라이트룸 검색용 이름 복사</span>
                    <span className="rounded-[9px] border border-line-strong bg-raised px-3 py-2 text-[13px] font-semibold">메모 포함 목록 복사</span>
                  </div>
                  <div className="mt-2.5 rounded-[9px] bg-[oklch(0.92_0_0)] px-3 py-2.5 font-mono text-[12px] text-text-2 dark:bg-[oklch(0.13_0_0)]">IMG_6978 IMG_7012 IMG_7231 IMG_7440 …</div>
                </LrCard>
                <LrCard n={2} title="라이트룸 라이브러리에서 그 결혼식 폴더 열기">
                  <p className="text-[14px] text-text-2">원본(RAW)을 가져온 폴더나 컬렉션을 골라요. 격자 보기(<K>G</K>)로 두세요.</p>
                </LrCard>
                <LrCard n={3} title="텍스트 필터에 붙여 넣기">
                  <div className="overflow-hidden rounded-[10px] border border-[oklch(0.33_0_0)] bg-[oklch(0.27_0_0)] text-[12px] text-[oklch(0.88_0_0)]">
                    <div className="flex gap-3.5 bg-[oklch(0.23_0_0)] px-2.5 py-[7px] text-[oklch(0.68_0_0)]"><span>라이브러리 필터:</span><b className="font-semibold text-white">텍스트</b><span>속성</span><span>메타데이터</span></div>
                    <div className="flex flex-wrap items-center gap-1.5 px-2.5 py-2">
                      <span className="rounded bg-[oklch(0.35_0_0)] px-2 py-[3px]">파일 이름 ▾</span><span className="rounded bg-[oklch(0.35_0_0)] px-2 py-[3px] font-semibold text-white outline outline-[1.5px] outline-[oklch(0.9_0.18_95)]">포함 ▾</span>
                      <span className="min-w-[140px] flex-1 rounded bg-[oklch(0.17_0_0)] px-2 py-1 font-mono text-[11px] text-white outline outline-[1.5px] outline-[oklch(0.9_0.18_95)]">IMG_6978 IMG_7012 IMG_7231 …</span>
                    </div>
                  </div>
                  <p className="mt-2.5 text-[14px] text-text-2">
                    <K>⌘</K>+<K>F</K>로 텍스트 필터를 열고, 앞 칸은 <b className="text-text">파일 이름</b>, 가운데 칸은 <b className="text-text">포함</b>으로 고른 뒤 붙여 넣어요.
                  </p>
                  <p className="mt-1.5 text-[13px] text-text-2">
                    <b className="text-text">가운데 칸이 &apos;모두 포함&apos;이면 아무것도 안 나와요.</b> 텍스트 필터는 처음에 &apos;모두 포함&apos;으로 열리니 꼭 &apos;포함&apos;으로 바꿔 주세요.
                  </p>
                </LrCard>
                <LrCard n={4} title="고른 원본만 남아요">
                  <div className="grid grid-cols-4 gap-[5px] rounded-lg bg-[oklch(0.23_0_0)] p-1.5">
                    {[[1, "IMG_6978"], [11, "IMG_7012"], [3, "IMG_7231"], [13, "IMG_7440"]].map(([s, n]) => (
                      <div key={n} className="rounded bg-[oklch(0.28_0_0)] p-1">
                        <Img s={s as number} className="block aspect-[3/2] w-full rounded-[2px]" />
                        <span className="mt-[3px] block text-center text-[9.5px] text-[oklch(0.78_0_0)]">{n}.CR3</span>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2 text-[13px] text-text-2"><K>⌘</K>+<K>A</K>로 전부 골라 컬렉션에 넣어 두면 편해요.</p>
                </LrCard>
              </div>
              <Tip className="bg-panel">
                <b>메모는 어떻게 봐요?</b> &apos;메모 포함 목록 복사&apos;를 누르면 <code className="text-[13px]">IMG_6978 — 얼굴을 조금 밝게</code>처럼 한 줄에 한 장씩 복사돼요. 메모장에 붙여 두고 보정할 때 참고하세요.<br />
                <b>목록은 14일 뒤 결혼식과 함께 지워져요.</b> 그 전에 복사해 두세요.
              </Tip>
            </div>
          </Section>

          {/* 자주 묻는 질문 */}
          <Section id="faq" step="자주 묻는 질문" title="헷갈릴 때">
            <div className="mt-3">
              {[
                ["JPG 이름을 이미 바꿔서 올렸어요.", "보정과 다운로드는 그대로 돼요. 다만 셀렉 목록의 이름이 원본과 달라서 라이트룸에서 바로 걸러지지 않아요. 다음 결혼식부터는 카메라가 붙인 이름 그대로 올려 주세요."],
                ["'장면'이 뭐예요?", "같은 빛에서 찍힌 사진 묶음이에요. 신부 대기실 창가, 본식 홀 조명, 해 질 녘 야외처럼 빛이 다르면 다른 장면이 돼요. 한톤이 자동으로 나눠요."],
                ["기준 사진은 꼭 한톤이 고른 걸 써야 하나요?", "아니요. '다른 사진을 기준으로 바꾸기'로 언제든 바꿀 수 있어요. 그 장면의 빛을 가장 잘 대표하는 사진이 좋아요."],
                ["직접 맞춘 사진이 나중에 바뀌지는 않나요?", "바뀌지 않아요. 나머지 사진에 다시 적용해도 작가님이 직접 맞춘 사진은 그대로 남아요."],
                ["사진은 얼마나 보관돼요? 다른 데 쓰이나요?", `${COPY.retention} ${COPY.noTraining}`],
                ["신랑·신부도 가입해야 하나요?", "아니요. 링크와 비밀번호 4자리만 있으면 휴대폰에서 바로 열려요."],
              ].map(([q, a], i) => (
                <details key={q} open={i === 0} className="group border-b border-line py-4">
                  <summary className="flex cursor-pointer list-none justify-between gap-4 text-[16px] font-semibold [&::-webkit-details-marker]:hidden">
                    {q}<span className="text-[20px] font-normal leading-none text-text-3 group-open:hidden" aria-hidden>+</span><span className="hidden text-[20px] font-normal leading-none text-text-3 group-open:inline" aria-hidden>−</span>
                  </summary>
                  <p className="mt-2.5 max-w-[66ch] text-[15px] leading-relaxed text-text-2">{a}</p>
                </details>
              ))}
            </div>
          </Section>
        </div>
      </div>
    </OuterShell>
  );
}

function FileCard({ ext, desc }: { ext: string; desc: string }) {
  return (
    <div className="flex items-center gap-3.5 rounded-[14px] bg-panel p-3.5 shadow-card">
      <Img s={1} className="h-14 w-[84px] shrink-0 rounded-md" />
      <div className="min-w-0">
        <div className="whitespace-nowrap text-[15px] font-bold tracking-[-0.01em] sm:text-[17px]">
          <em className="rounded bg-[oklch(0.84_0.12_86)] px-[3px] not-italic text-[oklch(0.2_0_0)]">IMG_6978</em>.{ext}
        </div>
        <div className="text-[13px] text-text-2">{desc}</div>
      </div>
    </div>
  );
}

function NameRows({ ok, title, rows, note }: { ok?: boolean; title: string; rows: [string, string][]; note: string }) {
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

function LrCard({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-[18px] bg-panel p-[18px] shadow-card">
      <span className="text-[12px] font-bold text-text-3">{n}</span>
      <b className="mb-2.5 mt-0.5 block text-[15.5px]">{title}</b>
      {children}
    </div>
  );
}
