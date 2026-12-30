// 渲染层 + 行为：可折叠块的 `data-role`、开合与折叠体显隐。

import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Collapsible } from "../Collapsible.tsx";

/** 受控的可折叠块。 */
function Demo({ initial = false }: { readonly initial?: boolean }) {
  const [open, setOpen] = useState(initial);
  return (
    <Collapsible open={open} onOpenChange={setOpen} trigger="高级选项">
      <span>折叠体里的内容</span>
    </Collapsible>
  );
}

describe("可折叠块渲染层", () => {
  test("关着时只有触发器：data-role、无障碍名与 aria-expanded=false", () => {
    render(<Demo />);
    expect(document.querySelector("[data-role='collapsible']")).toBeTruthy();
    const trigger = screen.getByRole("button", { name: "高级选项" });
    expect(trigger.getAttribute("data-role")).toBe("collapsible-trigger");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("折叠体里的内容")).toBeNull();
  });

  test("点触发器展开，再点收起（折叠体跟着进 / 出）", () => {
    render(<Demo />);
    fireEvent.click(screen.getByRole("button", { name: "高级选项" }));
    expect(screen.getByRole("button", { name: "高级选项" }).getAttribute("aria-expanded")).toBe(
      "true",
    );
    expect(screen.getByText("折叠体里的内容")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "高级选项" }));
    expect(screen.getByRole("button", { name: "高级选项" }).getAttribute("aria-expanded")).toBe(
      "false",
    );
    expect(screen.queryByText("折叠体里的内容")).toBeNull();
  });

  test("初始展开：折叠体带 data-open、没有 hidden", () => {
    render(<Demo initial />);
    const panel = document.querySelector("[data-role='collapsible-panel']");
    expect(panel?.hasAttribute("hidden")).toBe(false);
    expect(panel?.hasAttribute("data-open")).toBe(true);
  });
});
