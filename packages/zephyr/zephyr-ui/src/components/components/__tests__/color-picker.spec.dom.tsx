// 渲染层 + 行为：颜色选择的色域、色相滑块、文本框与两处无障碍名。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { ColorPicker } from "../ColorPicker.tsx";

/** 三处无障碍名的固定文案。 */
const LABELS = { label: "饱和度与明度", hueLabel: "色相", inputLabel: "颜色值" } as const;

describe("颜色选择渲染层", () => {
  test("色域、色相滑块与文本框都在：根是 group，两个滑块各有名字", () => {
    const { container } = render(
      <ColorPicker value="hsl(210 80% 50%)" onChange={() => {}} {...LABELS} />,
    );
    const root = container.querySelector("[data-role='color-picker']");
    expect(root?.getAttribute("role")).toBe("group");
    expect(root?.getAttribute("data-slot")).toBe("color-picker");
    // 色域与色相滑块的底是 ui-sdk 写的渐变变量（内联 style）。
    const area = container.querySelector("[data-slot='color-picker-area']");
    expect(area?.getAttribute("style")).toContain("--color-area-background");
    const slider = container.querySelector("[data-slot='color-picker-slider']");
    expect(slider?.getAttribute("style")).toContain("--color-slider-background");
    expect(screen.getByRole("slider", { name: "饱和度与明度" })).toBeTruthy();
    expect(screen.getByRole("slider", { name: "色相" })).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>("textbox", { name: "颜色值" }).value).not.toBe("");
  });

  test("在文本框里回车提交新颜色（走 onChange）", () => {
    const seen: string[] = [];
    render(
      <ColorPicker
        value="hsl(210 80% 50%)"
        onChange={(next) => {
          seen.push(next);
        }}
        {...LABELS}
      />,
    );
    const input = screen.getByRole<HTMLInputElement>("textbox", { name: "颜色值" });
    fireEvent.change(input, { target: { value: "#3366ff" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(seen.length).toBeGreaterThan(0);
    expect(seen[seen.length - 1]).toContain("#3366ff");
  });

  test("禁用：根落 data-disabled，文本框 disabled", () => {
    const { container } = render(
      <ColorPicker value="hsl(210 80% 50%)" onChange={() => {}} disabled {...LABELS} />,
    );
    expect(
      container.querySelector("[data-role='color-picker']")?.hasAttribute("data-disabled"),
    ).toBe(true);
    expect(screen.getByRole("textbox", { name: "颜色值" }).hasAttribute("disabled")).toBe(true);
  });
});
