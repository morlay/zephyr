// 渲染层 + 行为：组合框的 `data-role`、无障碍名、打字打开列表与选中。

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Combobox } from "../Combobox.tsx";

const OPTIONS = [
  { value: "cn", label: "中国" },
  { value: "jp", label: "日本" },
  { value: "kr", label: "韩国", disabled: true },
];

describe("组合框渲染层", () => {
  test("输入框与展开按钮各自带无障碍名，根带 data-role", () => {
    const { container } = render(
      <Combobox
        value="cn"
        options={OPTIONS}
        label="地区"
        toggleLabel="展开地区列表"
        emptyLabel="没有匹配的地区"
        onChange={() => {}}
      />,
    );
    expect(container.querySelector("[data-role='combobox']")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "地区" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "展开地区列表" })).toBeTruthy();
  });

  test("点展开：浮层列表出现，点一项请求新值", async () => {
    const seen: (string | null)[] = [];
    render(
      <Combobox
        value={null}
        options={OPTIONS}
        label="地区"
        toggleLabel="展开地区列表"
        emptyLabel="没有匹配的地区"
        onChange={(next) => {
          seen.push(next);
        }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "展开地区列表" }));
    await waitFor(() => {
      expect(document.querySelector("[data-role='combobox-content']")).toBeTruthy();
    });
    const items = document.querySelectorAll("[data-role='combobox-item']");
    expect(items.length).toBe(3);
    fireEvent.click(items[1]!);
    expect(seen).toEqual(["jp"]);
  });

  test("禁用：输入框与展开按钮都 disabled，根落 data-disabled", () => {
    const { container } = render(
      <Combobox
        value="cn"
        options={OPTIONS}
        label="地区"
        toggleLabel="展开地区列表"
        emptyLabel="没有匹配的地区"
        disabled
        onChange={() => {}}
      />,
    );
    expect(container.querySelector("[data-role='combobox']")?.hasAttribute("data-disabled")).toBe(
      true,
    );
    expect(screen.getByRole("combobox", { name: "地区" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("button", { name: "展开地区列表" }).hasAttribute("disabled")).toBe(
      true,
    );
  });
});
