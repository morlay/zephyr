// 渲染层 + 行为：工具栏的 `data-role`、无障碍名、分隔线与按下的回调。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Toolbar, type ToolbarItem } from "../Toolbar.tsx";

const ITEMS: readonly ToolbarItem[] = [
  { kind: "button", value: "bold", label: "加粗" },
  { kind: "button", value: "italic", label: "斜体", disabled: true },
  { kind: "separator", value: "sep-1" },
  { kind: "button", value: "clear", label: "清除" },
];

describe("工具栏渲染层", () => {
  test("根是 role=toolbar：无障碍名、data-role 与方向", () => {
    render(<Toolbar label="文本工具" items={ITEMS} />);
    const bar = screen.getByRole("toolbar", { name: "文本工具" });
    expect(bar.getAttribute("data-role")).toBe("toolbar");
    expect(bar.getAttribute("data-orientation")).toBe("horizontal");
    expect(document.querySelectorAll("[data-role='toolbar-button']").length).toBe(3);
    expect(screen.getByRole("separator")).toBeTruthy();
  });

  test("点按钮走 onAction（带它的值）", () => {
    const seen: string[] = [];
    render(
      <Toolbar
        label="文本工具"
        items={ITEMS}
        onAction={(value) => {
          seen.push(value);
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "加粗" }));
    expect(seen).toEqual(["bold"]);
  });

  test("禁用：单颗按钮落 aria-disabled + data-disabled 且点不动；整条禁用时全点不动", () => {
    let calls = 0;
    const { unmount } = render(
      <Toolbar
        label="文本工具"
        items={ITEMS}
        onAction={() => {
          calls += 1;
        }}
      />,
    );
    const italic = screen.getByRole("button", { name: "斜体" });
    expect(italic.getAttribute("aria-disabled")).toBe("true");
    expect(italic.getAttribute("data-disabled")).toBe("");
    fireEvent.click(italic);
    expect(calls).toBe(0);
    unmount();

    render(
      <Toolbar
        label="文本工具"
        items={ITEMS}
        disabled
        onAction={() => {
          calls += 1;
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "加粗" }));
    expect(calls).toBe(0);
  });

  test("竖排：根与分隔线都带 data-orientation", () => {
    render(<Toolbar label="文本工具" items={ITEMS} orientation="vertical" />);
    const bar = screen.getByRole("toolbar", { name: "文本工具" });
    expect(bar.getAttribute("data-orientation")).toBe("vertical");
    expect(screen.getByRole("separator").getAttribute("data-orientation")).toBe("horizontal");
  });
});
