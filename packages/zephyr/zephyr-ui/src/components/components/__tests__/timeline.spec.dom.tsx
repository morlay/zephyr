// 渲染层：时间线的 `data-role`、状态属性、首尾标记与文字档。

import { render } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Timeline, type TimelineItemData } from "../Timeline.tsx";

const ITEMS: readonly TimelineItemData[] = [
  { value: "build", status: "complete", title: "构建完成", time: "09:10" },
  {
    value: "test",
    status: "current",
    title: "跑测试",
    time: "09:20",
    description: "正在跑 12 个用例",
  },
  { value: "ship", title: "发布" },
];

describe("时间线渲染层", () => {
  test("root 是 list，每项一个 listitem；状态落在属性上", () => {
    const { container } = render(<Timeline items={ITEMS} />);
    const root = container.querySelector("[data-role='timeline']");
    expect(root?.getAttribute("role")).toBe("list");
    expect(root?.getAttribute("data-orientation")).toBe("vertical");
    const items = container.querySelectorAll("[data-role='timeline-item']");
    expect(items.length).toBe(3);
    expect(items[0]?.hasAttribute("data-complete")).toBe(true);
    expect(items[1]?.hasAttribute("data-current")).toBe(true);
    expect(items[1]?.getAttribute("aria-current")).toBe("step");
    expect(items[2]?.hasAttribute("data-upcoming")).toBe(true);
  });

  test("首尾标记：第一项 data-first，最后一项 data-last（连接线按它收掉）", () => {
    const { container } = render(<Timeline items={ITEMS} />);
    const items = container.querySelectorAll("[data-role='timeline-item']");
    expect(items[0]?.hasAttribute("data-first")).toBe(true);
    expect(items[2]?.hasAttribute("data-last")).toBe(true);
    expect(container.querySelectorAll("[data-slot='timeline-marker']").length).toBe(3);
    expect(container.querySelectorAll("[data-slot='timeline-connector']").length).toBe(3);
  });

  test("标题 / 时间 / 描述都在，可省的描述缺席时不占位", () => {
    const { container } = render(<Timeline items={ITEMS} />);
    expect(container.querySelectorAll("[data-slot='timeline-title']").length).toBe(3);
    expect(container.querySelectorAll("[data-slot='timeline-time']").length).toBe(2);
    expect(container.querySelectorAll("[data-slot='timeline-description']").length).toBe(1);
  });
});
