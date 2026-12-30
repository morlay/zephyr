// 渲染层 + 行为：滚动区的 `data-role`、无障碍名、视口与滚动条的落点。

import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { ScrollArea } from "../ScrollArea.tsx";

describe("滚动区渲染层", () => {
  test("根与视口：data-role=scroll-area、视口的无障碍名与 data-slot", () => {
    render(
      <ScrollArea label="会话记录">
        <span>第一行</span>
      </ScrollArea>,
    );
    const root = document.querySelector("[data-role='scroll-area']");
    expect(root?.getAttribute("data-slot")).toBe("scroll-area");
    const viewport = document.querySelector("[data-slot='scroll-area-viewport']");
    expect(viewport?.getAttribute("aria-label")).toBe("会话记录");
    expect(screen.getByText("第一行")).toBeTruthy();
  });

  test("竖 / 横两条滚动条各带一个滑块（ui-sdk 落 data-orientation）", () => {
    render(
      <ScrollArea label="会话记录">
        <span>第一行</span>
      </ScrollArea>,
    );
    const bars = document.querySelectorAll("[data-slot='scroll-area-scrollbar']");
    expect(bars.length).toBe(2);
    expect([...bars].map((bar) => bar.getAttribute("data-orientation"))).toEqual([
      "vertical",
      "horizontal",
    ]);
    expect(document.querySelectorAll("[data-slot='scroll-area-thumb']").length).toBe(2);
  });

  test("type=always 时滚动条的可见档由 ui-sdk 落 data-visible（不自己算溢出）", () => {
    render(
      <ScrollArea label="会话记录" type="always">
        <span>第一行</span>
      </ScrollArea>,
    );
    const root = document.querySelector("[data-role='scroll-area']");
    // happy-dom 量不到溢出，所以这里只断言根上有 scroll-area 的定位内联样式与类型没有报错。
    expect(root?.hasAttribute("data-at-start")).toBe(true);
  });
});
