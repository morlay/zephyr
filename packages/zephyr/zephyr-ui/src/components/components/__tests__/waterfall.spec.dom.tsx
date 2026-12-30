// 渲染层 + 行为：瀑布图的 `data-role`、无障碍名、列头 / 刻度、行与展开。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Waterfall, type WaterfallItem } from "../Waterfall.tsx";

const ITEMS: readonly WaterfallItem[] = [
  {
    value: "checkout",
    label: "POST /checkout",
    start: 0,
    duration: 920,
    children: [{ value: "auth", label: "auth.verify", start: 12, duration: 64 }],
  },
  { value: "script", label: "app.js", start: 100, duration: 300 },
];

describe("瀑布图渲染层", () => {
  test("根是 role=treegrid：无障碍名 + data-role=waterfall；列头与时间轴刻度都在", () => {
    render(
      <Waterfall
        label="网络请求"
        items={ITEMS}
        expanded={["checkout"]}
        nameLabel="名称"
        timelineLabel="时间轴"
      />,
    );
    const root = screen.getByRole("treegrid", { name: "网络请求" });
    expect(root.getAttribute("data-role")).toBe("waterfall");
    expect(screen.getByText("名称")).toBeTruthy();
    expect(screen.getByText("时间轴")).toBeTruthy();
    expect(document.querySelectorAll("[data-slot='waterfall-tick']").length).toBeGreaterThan(0);
  });

  test("展开着时子段可见（行带 data-role=waterfall-row 与 data-value）；折叠着时只剩两行", () => {
    const { unmount } = render(
      <Waterfall
        label="网络请求"
        items={ITEMS}
        expanded={["checkout"]}
        nameLabel="名称"
        timelineLabel="时间轴"
      />,
    );
    expect(document.querySelectorAll("[data-role='waterfall-row']").length).toBe(3);
    expect(screen.getByText("auth.verify")).toBeTruthy();
    expect(document.querySelectorAll("[data-slot='waterfall-bar']").length).toBe(3);
    unmount();

    render(
      <Waterfall
        label="网络请求"
        items={ITEMS}
        expanded={[]}
        nameLabel="名称"
        timelineLabel="时间轴"
      />,
    );
    expect(document.querySelectorAll("[data-role='waterfall-row']").length).toBe(2);
    expect(screen.queryByText("auth.verify")).toBeNull();
  });

  test("点展开箭头请求展开（受控：只回调），行上的位置变量归 ui-sdk", () => {
    const seen: (readonly string[])[] = [];
    render(
      <Waterfall
        label="网络请求"
        items={ITEMS}
        expanded={[]}
        onExpandedChange={(next) => {
          seen.push(next);
        }}
        nameLabel="名称"
        timelineLabel="时间轴"
      />,
    );
    const indicator = document.querySelector("[data-slot='waterfall-indicator']");
    if (!(indicator instanceof HTMLElement)) throw new Error("缺展开箭头");
    fireEvent.click(indicator);
    expect(seen).toEqual([["checkout"]]);
    // 行上的 --waterfall-start / --waterfall-size 是 ui-sdk 内联写的。
    const row = document.querySelector("[data-slot='waterfall-row']");
    expect(row?.getAttribute("style")).toContain("--waterfall-start");
  });
});
