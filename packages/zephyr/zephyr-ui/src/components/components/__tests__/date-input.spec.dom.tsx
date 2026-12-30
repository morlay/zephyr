// 渲染层：日期输入的分段（年 / 月 / 日）、无障碍名与状态属性。

import { render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { DateInput } from "../DateInput.tsx";

describe("日期输入渲染层", () => {
  test("根是 group：无障碍名走 label，段里三段可编辑（data-role 只挂可编辑的段）", () => {
    const { container } = render(
      <DateInput value="2026-03-14" onChange={() => {}} label="开始日期" locale="en-US" />,
    );
    const root = container.querySelector("[data-role='date-input']");
    expect(root?.getAttribute("role")).toBe("group");
    expect(root?.getAttribute("aria-label")).toBe("开始日期");
    const segments = [...container.querySelectorAll("[data-role='date-input-segment']")];
    expect(segments.length).toBe(3);
    // 每段都有读屏名（ui-sdk 按段给：年 / 月 / 日），且都在无障碍树里。
    for (const segment of segments) {
      expect(segment.getAttribute("role")).toBe("spinbutton");
      expect((segment.getAttribute("aria-label") ?? "").length).toBeGreaterThan(0);
    }
    expect(screen.getAllByRole("spinbutton").length).toBe(3);
  });

  test("空值落 data-empty；禁用落 data-disabled", () => {
    const { container, unmount } = render(
      <DateInput value={null} onChange={() => {}} label="开始日期" locale="en-US" />,
    );
    expect(container.querySelector("[data-role='date-input']")?.hasAttribute("data-empty")).toBe(
      true,
    );
    unmount();

    const disabled = render(
      <DateInput value="2026-03-14" onChange={() => {}} label="开始日期" disabled locale="en-US" />,
    );
    expect(
      disabled.container.querySelector("[data-role='date-input']")?.hasAttribute("data-disabled"),
    ).toBe(true);
  });
});
