// 渲染层 + 行为：可调分栏的 `data-role`、面板与把手、分隔符语义。

import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Resizable, type ResizablePanelData } from "../Resizable.tsx";

/** 两格面板（带最小 / 最大占比）。 */
const PANELS: readonly ResizablePanelData[] = [
  { id: "nav", children: <span>导航</span>, defaultSize: 30, minSize: 20 },
  { id: "main", children: <span>正文</span> },
];

describe("可调分栏渲染层", () => {
  test("root 是 flex 行（内联样式由 ui-sdk 给），两格面板各带 data-role", () => {
    const { container } = render(<Resizable panels={PANELS} />);
    const root = container.querySelector("[data-role='resizable']");
    expect(root?.getAttribute("data-slot")).toBe("resizable");
    expect(root?.getAttribute("data-orientation")).toBe("horizontal");
    expect(root?.getAttribute("style")).toContain("display: flex");
    const panels = container.querySelectorAll("[data-role='resizable-panel']");
    expect(panels.length).toBe(2);
    expect(screen.getByText("导航")).toBeTruthy();
  });

  test("把手是分隔符：role=separator，两格之间只有一个", () => {
    const { container } = render(<Resizable panels={PANELS} />);
    const handles = container.querySelectorAll("[data-role='resizable-handle']");
    expect(handles.length).toBe(1);
    const handle = screen.getByRole("separator");
    expect(handle.getAttribute("data-role")).toBe("resizable-handle");
    expect(handle.getAttribute("aria-orientation")).toBe("vertical");
  });

  test("面板的 id 与初始占比落在 DOM 上（panel 的 id 就是 layout 的键）", () => {
    const { container } = render(<Resizable panels={PANELS} />);
    const nav = container.querySelector("#nav");
    expect(nav?.getAttribute("data-role")).toBe("resizable-panel");
    expect(nav?.getAttribute("style")).toContain("--resizable-panel-size");
    expect(container.querySelector("#main")).toBeTruthy();
  });

  test("竖排：root 落 data-orientation=vertical，把手改 aria-orientation=horizontal", () => {
    const { container } = render(<Resizable panels={PANELS} orientation="vertical" />);
    expect(
      container.querySelector("[data-role='resizable']")?.getAttribute("data-orientation"),
    ).toBe("vertical");
    expect(screen.getByRole("separator").getAttribute("aria-orientation")).toBe("horizontal");
  });
});
