// 渲染层 + 行为：轮播的 `data-role`、无障碍名、幻灯片与翻页。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Carousel, type CarouselSlide } from "../Carousel.tsx";

const SLIDES: readonly CarouselSlide[] = [
  { value: "one", content: <span>第一张</span> },
  { value: "two", content: <span>第二张</span> },
];

describe("轮播渲染层", () => {
  test("根：role=region + 无障碍名 + data-role=carousel；幻灯片带 data-role", () => {
    render(
      <Carousel
        label="推荐"
        slides={SLIDES}
        page={0}
        onPageChange={() => {}}
        previousLabel="上一页"
        nextLabel="下一页"
        indicatorsLabel="页码"
      />,
    );
    const root = screen.getByRole("region", { name: "推荐" });
    expect(root.getAttribute("data-role")).toBe("carousel");
    const slides = document.querySelectorAll("[data-role='carousel-slide']");
    expect(slides.length).toBe(2);
    expect(slides[0]?.getAttribute("data-value")).toBe("one");
  });

  test("翻页按钮与指示器：第一页时「上一页」aria-disabled；点「下一页」走 onPageChange(1)", () => {
    const seen: number[] = [];
    render(
      <Carousel
        label="推荐"
        slides={SLIDES}
        page={0}
        onPageChange={(next) => {
          seen.push(next);
        }}
        previousLabel="上一页"
        nextLabel="下一页"
        indicatorsLabel="页码"
      />,
    );
    expect(screen.getByRole("button", { name: "上一页" }).getAttribute("aria-disabled")).toBe(
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "下一页" }));
    expect(seen).toEqual([1]);
    expect(document.querySelectorAll("[data-role='carousel-indicator']").length).toBe(2);
  });

  test("指示器是 tablist 的一个 tab 停点（ui-sdk 落 role=tab）", () => {
    render(
      <Carousel
        label="推荐"
        slides={SLIDES}
        page={0}
        onPageChange={() => {}}
        previousLabel="上一页"
        nextLabel="下一页"
        indicatorsLabel="页码"
      />,
    );
    expect(screen.getByRole("tablist", { name: "页码" })).toBeTruthy();
    // 每个指示器都是 tab；happy-dom 量不到页数，ui-sdk 把多出来的指示器藏起来（`hidden`），
    // 所以按 role 只能查到当前可访问的那一颗 —— 数量按 DOM 查。
    expect(screen.getAllByRole("tab").length).toBe(1);
    expect(document.querySelectorAll("[role='tab']").length).toBe(2);
  });
});
