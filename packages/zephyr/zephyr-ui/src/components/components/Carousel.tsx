// 轮播：一页一张幻灯片的翻页区，带上一页 / 下一页与指示点。
// 翻页、吸附滚动、键盘与指示器（tablist）都由 `@ui-sdk/react/carousel` 绑定（视口内联写 `overflow` 与
// `scroll-snap-type`，幻灯片内联写 `flex-shrink` 与 `scroll-snap-align`）；每页固定一张（不暴露
// `slidesPerPage`），自动播放（`CarouselPlayToggle`）也不包。
// 视觉自写（上游 `ui-primitives` 没有同名件）：幻灯片照本包 `ListGroup` 的卡片底座（0.5px
// `--dsw-alias-border-l2` 描边、`--dsw-alias-bg-layer-1` 底、`--dsw-radius-lg`），翻页按钮照本包
// `IconButton` 的 28×28 方按钮，指示点照本包 `Pagination` 的当前页档（主色底）。

import type { ReactNode } from "react";
import {
  Carousel as UiCarousel,
  CarouselContent,
  CarouselIndicator,
  CarouselIndicatorGroup,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  CarouselViewport,
} from "@ui-sdk/react/carousel";
import { classes } from "../classes.ts";
import { ChevronLeft, ChevronRight } from "../icons/icons.tsx";
import { carouselControlsStyle, carouselIndicatorsStyle, carouselRecipe } from "./Carousel.css.ts";

/** 一张幻灯片。 */
export interface CarouselSlide {
  /** 这张幻灯片的稳定值。 */
  value: string;
  /** 幻灯片的内容。 */
  content: ReactNode;
}

export interface CarouselProps {
  /** 轮播的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 按顺序排的幻灯片。 */
  slides: readonly CarouselSlide[];
  /** 当前页（从 0 起）；控件完全受控。 */
  page: number;
  /** 请求的下一页。 */
  onPageChange: (next: number) => void;
  /** 「上一页」的无障碍名（本地化，由渲染点给）。 */
  previousLabel: string;
  /** 「下一页」的无障碍名（本地化，由渲染点给）。 */
  nextLabel: string;
  /** 指示器组的无障碍名（本地化，由渲染点给）。 */
  indicatorsLabel: string;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个轮播。
 * @param props - 幻灯片、当前页、回调与三个无障碍名。
 * @returns 视口、翻页按钮与指示点。
 */
export function Carousel({
  label,
  slides,
  page,
  onPageChange,
  previousLabel,
  nextLabel,
  indicatorsLabel,
  className,
}: CarouselProps): ReactNode {
  return (
    <UiCarousel
      aria-label={label}
      page={page}
      onPageChange={(next) => {
        onPageChange(next);
      }}
      data-role="carousel"
      className={classes(carouselRecipe().root, className)}
    >
      <CarouselViewport className={classes(carouselRecipe().viewport)}>
        <CarouselContent className={classes(carouselRecipe().content)}>
          {slides.map((slide) => (
            <CarouselItem
              key={slide.value}
              data-role="carousel-slide"
              data-value={slide.value}
              className={classes(carouselRecipe().item)}
            >
              {slide.content}
            </CarouselItem>
          ))}
        </CarouselContent>
      </CarouselViewport>
      <div className={carouselControlsStyle}>
        <CarouselPrevious
          aria-label={previousLabel}
          data-role="carousel-previous"
          className={(state) => classes(carouselRecipe(state).previous)}
        >
          <ChevronLeft size={14} strokeWidth={1.5} aria-hidden="true" />
        </CarouselPrevious>
        <CarouselIndicatorGroup
          aria-label={indicatorsLabel}
          data-role="carousel-indicators"
          className={carouselIndicatorsStyle}
        >
          {slides.map((slide, index) => (
            <CarouselIndicator
              key={slide.value}
              aria-label={`${index + 1}`}
              data-role="carousel-indicator"
              className={(state) => classes(carouselRecipe(state).indicator)}
            />
          ))}
        </CarouselIndicatorGroup>
        <CarouselNext
          aria-label={nextLabel}
          data-role="carousel-next"
          className={(state) => classes(carouselRecipe(state).next)}
        >
          <ChevronRight size={14} strokeWidth={1.5} aria-hidden="true" />
        </CarouselNext>
      </div>
    </UiCarousel>
  );
}
