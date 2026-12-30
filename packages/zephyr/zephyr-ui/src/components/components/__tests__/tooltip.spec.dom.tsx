// 渲染层：气泡挂在单个锚点上（无障碍描述 + 文案 + `data-role`）。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { IconButton } from "../IconButton.tsx";
import { Tooltip } from "../Tooltip.tsx";

describe("气泡提示渲染层", () => {
  test("锚点拿到 aria-describedby 指向气泡；气泡带 role=tooltip 与 data-role", () => {
    render(
      <Tooltip label="重试" side="bottom">
        <IconButton label="重试">
          <span />
        </IconButton>
      </Tooltip>,
    );
    const anchor = screen.getByRole("button", { name: "重试" });
    const describedBy = anchor.getAttribute("aria-describedby");
    expect(describedBy).not.toBeNull();
    const bubble = document.getElementById(describedBy ?? "");
    expect(bubble?.getAttribute("role")).toBe("tooltip");
    expect(bubble?.getAttribute("data-role")).toBe("tooltip");
    expect(bubble?.textContent).toBe("重试");
  });

  test("锚点照常渲染：它自己的无障碍名与图标没被气泡顶掉", () => {
    render(
      <Tooltip label="编辑" side="bottom">
        <IconButton label="编辑" onClick={() => {}}>
          <span data-testid="glyph" />
        </IconButton>
      </Tooltip>,
    );
    const anchor = screen.getByRole("button", { name: "编辑" });
    expect(anchor.getAttribute("data-role")).toBe("icon-button");
    expect(anchor.querySelector("[data-testid='glyph']")).toBeTruthy();
  });

  test("打开时气泡带 data-side 与 data-slot=tooltip-content（transform 复位规则就挂在这两个属性上）", () => {
    render(
      <Tooltip label="重试" side="bottom">
        <IconButton label="重试">
          <span />
        </IconButton>
      </Tooltip>,
    );
    const anchor = screen.getByRole("button", { name: "重试" });
    fireEvent.focusIn(anchor);
    fireEvent.pointerEnter(anchor);
    const bubble = document.querySelector("[data-role='tooltip']");
    expect(bubble?.getAttribute("data-slot")).toBe("tooltip-content");
    expect(bubble?.getAttribute("data-side")).toBe("bottom");
  });
});
