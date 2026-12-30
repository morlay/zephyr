// 渲染层 + 行为：日历的 `data-role`、网格语义、选中档与翻页。

import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Calendar } from "../Calendar.tsx";

/** 受控的日历：选中日期与月份都由本组件持有。 */
function Demo({ initial = "2026-03-14" }: { readonly initial?: string | null }) {
  const [value, setValue] = useState<string | null>(initial);
  return (
    <Calendar
      value={value}
      onChange={setValue}
      label="发布日期"
      previousLabel="上一月"
      nextLabel="下一月"
      locale="en-US"
    />
  );
}

describe("日历渲染层", () => {
  test("网格语义：root 有 data-role，网格是 role=grid，每格 data-date 可定位", () => {
    const { container } = render(<Demo />);
    const root = container.querySelector("[data-role='calendar']");
    expect(root?.getAttribute("data-slot")).toBe("calendar");
    expect(root?.getAttribute("data-mode")).toBe("single");
    expect(screen.getByRole("grid")).toBeTruthy();
    expect(container.querySelectorAll("[data-role='calendar-day']").length).toBeGreaterThanOrEqual(
      28,
    );
    expect(container.querySelector("[data-date='2026-03-14']")).toBeTruthy();
  });

  test("选中的那一天落 data-selected；没选时一格都不带", () => {
    const { container, unmount } = render(<Demo />);
    const selected = container.querySelector("[data-date='2026-03-14']");
    expect(selected?.hasAttribute("data-selected")).toBe(true);
    expect(selected?.getAttribute("aria-selected")).toBe("true");
    expect(container.querySelectorAll("[data-selected]").length).toBe(1);
    unmount();

    const empty = render(<Demo initial={null} />);
    expect(empty.container.querySelectorAll("[data-selected]").length).toBe(0);
  });

  test("点另一天走 onChange；翻页按钮的无障碍名走本包的本地化文案", () => {
    const seen: (string | null)[] = [];
    function Probe() {
      const [value, setValue] = useState<string | null>("2026-03-14");
      return (
        <Calendar
          value={value}
          onChange={(next) => {
            seen.push(next);
            setValue(next);
          }}
          label="发布日期"
          previousLabel="上一月"
          nextLabel="下一月"
          locale="en-US"
        />
      );
    }
    const { container } = render(<Probe />);
    const other = container.querySelector("[data-date='2026-03-20']");
    if (!(other instanceof HTMLElement)) throw new Error("缺 2026-03-20 那一格");
    fireEvent.click(other);
    expect(seen).toEqual(["2026-03-20"]);
    expect(screen.getByRole("button", { name: "上一月" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "下一月" })).toBeTruthy();
  });
});
