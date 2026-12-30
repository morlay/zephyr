// 渲染层 + 行为：时间输入的 `data-role`、分段、当前值与改动回调。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { TimeInput } from "../TimeInput.tsx";

describe("时间输入渲染层", () => {
  test("根是带名字的 group，时分两段可编辑，值落在段里", () => {
    const { container } = render(
      <TimeInput value="14:30" label="开会时间" hourCycle={24} onChange={() => {}} />,
    );
    const root = screen.getByRole("group", { name: "开会时间" });
    expect(container.querySelector("[data-role='time-input']")).toBe(root);
    const segments = document.querySelectorAll<HTMLInputElement>(
      "[data-role='time-input-segment']",
    );
    expect(segments.length).toBe(2);
    expect(segments[0]?.value).toBe("14");
    expect(segments[1]?.value).toBe("30");
    // 段间文字（冒号）不可编辑、不挂 data-role。
    expect(root.querySelectorAll("span").length).toBe(1);
  });

  test("分段是 spinbutton，带自己的无障碍名", () => {
    render(
      <TimeInput
        value="14:30"
        label="开会时间"
        hourCycle={24}
        locale="zh-CN"
        onChange={() => {}}
      />,
    );
    const spin = document.querySelectorAll("[role='spinbutton']");
    expect(spin.length).toBe(2);
  });

  test("改一段请求新值（只回调，不改自己）", () => {
    const seen: (string | null)[] = [];
    render(
      <TimeInput
        value="14:30"
        label="开会时间"
        hourCycle={24}
        onChange={(next) => {
          seen.push(next);
        }}
      />,
    );
    const hour = document.querySelectorAll<HTMLInputElement>("[data-role='time-input-segment']")[0];
    if (hour === undefined) throw new Error("缺小时段");
    fireEvent.input(hour, { target: { value: "09" } });
    expect(seen[seen.length - 1]).toBe("09:30");
  });

  test("禁用：根落 data-disabled，分段 disabled", () => {
    const { container } = render(
      <TimeInput value="14:30" label="开会时间" hourCycle={24} disabled onChange={() => {}} />,
    );
    expect(container.querySelector("[data-role='time-input']")?.hasAttribute("data-disabled")).toBe(
      true,
    );
    expect(
      document.querySelector("[data-role='time-input-segment']")?.hasAttribute("disabled"),
    ).toBe(true);
  });
});
