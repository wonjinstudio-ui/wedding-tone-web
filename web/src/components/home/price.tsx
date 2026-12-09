// 소개 페이지 ⑥ 가격(2026-12-08 메인 페이지, 설계 3-2·3-6). 서버 부품.
// 지금은 시험 운영이라 '정식 출시 뒤 가격'을 미리 알리기만 함. 결제가 붙는 날 이 파일 한 곳만 고침:
//   제목의 '정식 출시 뒤'와 COPY.trialFree 줄을 빼고, 결제 시점·결제 안심 고정 문구를 넣음(그때 test/home.test.ts의 금지 목록과 'trialFree 두 곳' 검사도 함께 고침)
import { CalendarRange, Gift, Images, type LucideIcon } from "lucide-react";
import { COPY, PRICE, fmt } from "@/lib/api";

const PLANS: { name: string; price: string; note: string; icon: LucideIcon }[] = [
  { name: "첫 결혼식 1건", price: "무료", note: COPY.trial, icon: Gift },
  { name: "결혼식 1건", price: fmt.krw(PRICE.wedding), note: "결혼식마다 한 번 결제해요.", icon: Images },
  { name: "30일 무제한", price: fmt.krw(PRICE.month), note: "결제한 날부터 30일 · 자동으로 다시 결제되지 않아요.", icon: CalendarRange },
];

export function PriceSection() {
  return (
    <section id="price" aria-labelledby="price-title" className="scroll-mt-[100px]">
      <p className="inline-block rounded-[12px] bg-raised px-4 py-2.5 text-[15px] font-semibold text-text">{COPY.trialFree}</p>
      <h2 id="price-title" className="mt-6 text-[26px] font-bold leading-[1.25] tracking-[-0.02em] sm:text-[28px]">정식 출시 뒤 가격</h2>
      <ul className="mt-8 grid gap-4 md:grid-cols-3">
        {PLANS.map((p) => (
          <li key={p.name} className="rounded-[18px] bg-panel p-6 shadow-card">
            <p className="flex items-center gap-2 text-[15px] font-semibold text-text-2"><p.icon className="size-4" aria-hidden />{p.name}</p>
            <p className="mt-2 text-[30px] font-bold tracking-[-0.02em] tnum">{p.price}</p>
            <p className="mt-2 text-[14px] leading-relaxed text-text-2">{p.note}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
