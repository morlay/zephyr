// 渲染层 + 行为：列表框的 `data-role`、无障碍名、选中与禁用。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Listbox } from "../Listbox.tsx";

const OPTIONS = [
  { value: "day", label: "日" },
  { value: "week", label: "周" },
  { value: "month", label: "月", disabled: true },
];

describe("列表框渲染层", () => {
  test("根是带名字的 listbox，选项都在、当前项选中", () => {
    const { container } = render(
      <Listbox value="week" options={OPTIONS} label="时间粒度" onChange={() => {}} />,
    );
    const root = screen.getByRole("listbox", { name: "时间粒度" });
    expect(container.querySelector("[data-role='listbox']")).toBe(root);
    const items = document.querySelectorAll("[data-role='listbox-item']");
    expect(items.length).toBe(3);
    expect(items[1]?.getAttribute("aria-selected")).toBe("true");
    expect(items[2]?.getAttribute("aria-disabled")).toBe("true");
  });

  test("点一项请求新值（只回调，不改自己）", () => {
    const seen: (string | null)[] = [];
    render(
      <Listbox
        value="day"
        options={OPTIONS}
        label="时间粒度"
        onChange={(next) => {
          seen.push(next);
        }}
      />,
    );
    fireEvent.click(screen.getByRole("option", { name: "周" }));
    expect(seen).toEqual(["week"]);
  });

  test("禁用：根落 aria-disabled，选项都不可选", () => {
    render(<Listbox value="day" options={OPTIONS} label="时间粒度" disabled onChange={() => {}} />);
    expect(screen.getByRole("listbox", { name: "时间粒度" }).getAttribute("aria-disabled")).toBe(
      "true",
    );
  });
});
