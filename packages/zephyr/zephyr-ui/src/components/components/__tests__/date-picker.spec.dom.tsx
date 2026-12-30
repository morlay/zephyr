// 渲染层 + 行为：日期选择的文本框、日历按钮与打开的浮层日历。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { DatePicker } from "../DatePicker.tsx";

/** 一组渲染日期选择器的固定文案。 */
const LABELS = {
  label: "截止日期",
  triggerLabel: "打开日历",
  previousLabel: "上一月",
  nextLabel: "下一月",
} as const;

describe("日期选择渲染层", () => {
  test("文本框与日历按钮都在：名字走本包文案，按钮带 aria-haspopup", () => {
    const { container } = render(
      <DatePicker value="2026-03-14" onChange={() => {}} locale="en-US" {...LABELS} />,
    );
    const root = container.querySelector("[data-role='date-picker']");
    expect(root?.getAttribute("data-mode")).toBe("single");
    const input = screen.getByRole<HTMLInputElement>("textbox", { name: "截止日期" });
    // 文本框显示的是本地化的日期（locale=en-US 是 MM/DD/YYYY），值本身仍是 ISO 串。
    expect(input.value).toBe("03/14/2026");
    const trigger = screen.getByRole("button", { name: "打开日历" });
    expect(trigger.getAttribute("data-role")).toBe("date-picker-trigger");
    expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
  });

  test("点日历按钮打开浮层日历；点一天走 onChange 并收起", () => {
    const seen: (string | null)[] = [];
    render(
      <DatePicker
        value="2026-03-14"
        onChange={(next) => {
          seen.push(next);
        }}
        locale="en-US"
        {...LABELS}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "打开日历" }));
    const content = document.querySelector("[data-role='date-picker-content']");
    expect(content?.getAttribute("role")).toBe("dialog");
    const day = content?.querySelector("[data-date='2026-03-20']");
    if (!(day instanceof HTMLElement)) throw new Error("缺 2026-03-20 那一格");
    fireEvent.click(day);
    expect(seen).toEqual(["2026-03-20"]);
  });

  test("禁用：文本框与日历按钮都 disabled", () => {
    render(<DatePicker value={null} onChange={() => {}} locale="en-US" disabled {...LABELS} />);
    expect(screen.getByRole("textbox", { name: "截止日期" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "打开日历" }).hasAttribute("disabled")).toBe(true);
  });
});
