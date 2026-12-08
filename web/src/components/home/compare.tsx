"use client";
// 소개 페이지 첫 화면의 끌어서 보는 전후 비교(2026-12-08 메인 페이지, 설계 3-2 ①). 사진은 public/brand/ 아래 이름.
// 휴대폰에서는 손가락으로 끌기, 컴퓨터에서는 끌기·←→ 키(손잡이에 포커스). 소개 페이지에서 움직이는 것은 이것과 질문 펴기뿐.
// react-compare-slider는 서버와 브라우저에서 style이 달라 하이드레이션 경고가 남 → 서버 그림과 첫 화면은 같은 모양의 반반 그림, 마운트 뒤에 슬라이더로.
// 손잡이의 읽어 주는 이름을 한국어로 넣으려고 미리 만든 ReactCompareSlider 대신 조립형 부품(components·hooks)을 씀 — 라이브러리가 포커스 테두리를 지워서 바깥 틀에 링을 그림
import { ReactCompareSliderHandle, ReactCompareSliderImage } from "react-compare-slider";
import { HandleRoot, Item, Provider, Root } from "react-compare-slider/components";
import { useReactCompareSlider } from "react-compare-slider/hooks";
import { useMounted } from "@/components/app/theme";

const TAG = "pointer-events-none absolute bottom-3 z-10 rounded-md bg-black/55 px-2.5 py-1 text-[12px] font-medium text-white";
const IMG = "absolute inset-0 size-full object-cover";

export function Compare({ before, after, alt, labels = alt }: {
  before: string; after: string; alt: [string, string]; labels?: [string, string];
}) {
  const mounted = useMounted();
  return (
    <figure>
      <div className="relative overflow-hidden rounded-[20px] bg-raised outline-none has-[[data-rcs=handle-root]:focus-visible]:ring-2 has-[[data-rcs=handle-root]:focus-visible]:ring-brand-fg has-[[data-rcs=handle-root]:focus-visible]:ring-offset-2 has-[[data-rcs=handle-root]:focus-visible]:ring-offset-page"
        style={{ aspectRatio: "4 / 3" }}>
        {mounted ? (
          <Slider before={`/brand/${before}`} after={`/brand/${after}`} alt={alt} />
        ) : (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/brand/${before}`} alt={alt[0]} className={IMG} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/brand/${after}`} alt={alt[1]} className={IMG} style={{ clipPath: "inset(0 0 0 50%)" }} />
            <span aria-hidden className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-white" />
          </>
        )}
        <span aria-hidden className={`${TAG} left-3`}>{labels[0]}</span>
        <span aria-hidden className={`${TAG} right-3`}>{labels[1]}</span>
      </div>
      <figcaption className="mt-2.5 text-center text-[13px] text-text-3">가운데 손잡이를 좌우로 끌어 비교해 보세요</figcaption>
    </figure>
  );
}

function Slider({ before, after, alt }: { before: string; after: string; alt: [string, string] }) {
  const slider = useReactCompareSlider();
  return (
    <Provider {...slider}>
      <Root className="size-full">
        <Item item="itemOne"><ReactCompareSliderImage src={before} alt={alt[0]} /></Item>
        <Item item="itemTwo"><ReactCompareSliderImage src={after} alt={alt[1]} /></Item>
        <HandleRoot aria-label="전후 비교 위치"><ReactCompareSliderHandle /></HandleRoot>
      </Root>
    </Provider>
  );
}
