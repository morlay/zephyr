// 渲染层 + 行为：滑块的 `data-role`、无障碍名、轨道与键盘步进。

import { render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Slider } from "../Slider.tsx";

/** 受控的滑块。 */
function Demo() {
  const [value, setValue] = useState(2);
  return <Slider value={value} onChange={setValue} min={0} max={5} label="重试次数" showValue />;
}

describe("滑块渲染层", () => {
  test("根是 group：轨道 / 指示条 / 滑块都在，名字走 label", () => {
    const { container } = render(<Demo />);
    const root = container.querySelector("[data-role='slider']");
    expect(root?.getAttribute("role")).toBe("group");
    expect(root?.getAttribute("data-orientation")).toBe("horizontal");
    expect(container.querySelector("[data-slot='slider-track']")).toBeTruthy();
    expect(container.querySelector("[data-slot='slider-indicator']")).toBeTruthy();
    const input = screen.getByRole<HTMLInputElement>("slider", { name: "重试次数" });
    expect(input.type).toBe("range");
    expect(input.value).toBe("2");
  });

  test("数值文字跟着值走（output 挂 aria-live=off）", () => {
    const { container } = render(<Demo />);
    const value = container.querySelector("[data-slot='slider-value']");
    expect(value?.textContent).toBe("2");
    expect(value?.getAttribute("aria-live")).toBe("off");
  });

  test("原生 range 带 min / max / step，且它才是聚焦的那一格（role=slider）", () => {
    const { container } = render(
      <Slider value={2} onChange={() => {}} min={0} max={5} step={1} label="重试次数" />,
    );
    const input = container.querySelector("[data-slot='slider-thumb-input']");
    if (!(input instanceof HTMLInputElement)) throw new Error("缺原生 range");
    expect(input.getAttribute("role")).toBe("slider");
    expect(input.min).toBe("0");
    expect(input.max).toBe("5");
    expect(input.step).toBe("1");
    expect(input.value).toBe("2");
  });

  test("禁用：根落 data-disabled，原生 range disabled", () => {
    const { container } = render(
      <Slider value={2} onChange={() => {}} label="重试次数" disabled />,
    );
    expect(container.querySelector("[data-role='slider']")?.hasAttribute("data-disabled")).toBe(
      true,
    );
    expect(screen.getByRole("slider", { name: "重试次数" }).hasAttribute("disabled")).toBe(true);
  });
});
