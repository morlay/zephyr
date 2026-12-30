// 渲染层 + 行为：下拉选择的 `data-role`、无障碍名、打开 / 选中 / 禁用。

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Select } from "../Select.tsx";

const OPTIONS = [
  { value: "day", label: "日" },
  { value: "week", label: "周" },
  { value: "month", label: "月", disabled: true },
];

describe("下拉选择渲染层", () => {
  test("触发按钮带无障碍名、当前值显示选中项的 label", () => {
    const { container } = render(
      <Select value="week" options={OPTIONS} label="时间粒度" onChange={() => {}} />,
    );
    const trigger = screen.getByRole("combobox", { name: "时间粒度" });
    expect(container.querySelector("[data-role='select']")).toBe(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.textContent).toContain("周");
  });

  test("未选时显示提示文字（data-placeholder）", () => {
    render(
      <Select
        value={null}
        options={OPTIONS}
        label="时间粒度"
        placeholder="选一个粒度"
        onChange={() => {}}
      />,
    );
    const trigger = screen.getByRole("combobox", { name: "时间粒度" });
    expect(trigger.hasAttribute("data-placeholder")).toBe(true);
    expect(trigger.textContent).toContain("选一个粒度");
  });

  test("点开：浮层列表出现，选项带 data-role；点一项请求新值", async () => {
    const seen: (string | null)[] = [];
    render(
      <Select
        value="day"
        options={OPTIONS}
        label="时间粒度"
        onChange={(next) => {
          seen.push(next);
        }}
      />,
    );
    fireEvent.click(screen.getByRole("combobox", { name: "时间粒度" }));
    await waitFor(() => {
      expect(document.querySelector("[data-role='select-content']")).toBeTruthy();
    });
    const items = document.querySelectorAll("[data-role='select-item']");
    expect(items.length).toBe(3);
    fireEvent.click(items[1]!);
    expect(seen).toEqual(["week"]);
  });

  test("禁用：触发按钮 disabled 且根落 data-disabled", () => {
    render(<Select value="day" options={OPTIONS} label="时间粒度" disabled onChange={() => {}} />);
    const trigger = screen.getByRole("combobox", { name: "时间粒度" });
    expect(trigger.hasAttribute("disabled")).toBe(true);
    expect(trigger.getAttribute("data-disabled")).toBe("");
  });
});
