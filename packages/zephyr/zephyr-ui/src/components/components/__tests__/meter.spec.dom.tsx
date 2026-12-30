// 渲染层：量值条的 `data-role`、无障碍值与范围。

import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Meter } from "../Meter.tsx";

describe("量值条渲染层", () => {
  test("root 是 meter：无障碍名走 label，值与范围走 aria-*", () => {
    render(<Meter value={60} min={0} max={200} label="磁盘占用" showValue />);
    const meter = screen.getByRole("meter", { name: "磁盘占用" });
    expect(meter.getAttribute("data-role")).toBe("meter");
    expect(meter.getAttribute("data-slot")).toBe("meter");
    expect(meter.getAttribute("aria-valuenow")).toBe("60");
    expect(meter.getAttribute("aria-valuemin")).toBe("0");
    expect(meter.getAttribute("aria-valuemax")).toBe("200");
    expect(meter.textContent).toContain("30%");
  });

  test("轨道与指示条都在，数值可见但读屏不重复念（aria-hidden）", () => {
    const { container } = render(<Meter value={60} label="磁盘占用" showValue />);
    expect(container.querySelector("[data-slot='meter-track']")).toBeTruthy();
    expect(container.querySelector("[data-slot='meter-indicator']")).toBeTruthy();
    const value = container.querySelector("[data-slot='meter-value']");
    expect(value?.getAttribute("aria-hidden")).toBe("true");
  });
});
