// 渲染层 + 行为：菜单栏的 `data-role`、无障碍名、打开的面板与选中。

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import { Menubar, type MenubarMenu } from "../Menubar.tsx";

const MENUS: readonly MenubarMenu[] = [
  {
    value: "file",
    label: "文件",
    items: [
      { id: "new", label: "新建" },
      { id: "open", label: "打开", disabled: true },
    ],
  },
  { value: "edit", label: "编辑", items: [{ id: "undo", label: "撤销" }] },
];

describe("菜单栏渲染层", () => {
  test("根是 role=menubar：无障碍名 + data-role=menubar；每只菜单一个 data-role=menubar-trigger", () => {
    render(<Menubar label="应用菜单" menus={MENUS} />);
    const bar = screen.getByRole("menubar", { name: "应用菜单" });
    expect(bar.getAttribute("data-role")).toBe("menubar");
    const triggers = document.querySelectorAll("[data-role='menubar-trigger']");
    expect(triggers.length).toBe(2);
  });

  test("点触发器打开面板：条目带 data-role=menubar-item，选中走 onSelect", () => {
    const seen: string[] = [];
    render(
      <Menubar
        label="应用菜单"
        menus={MENUS}
        onSelect={(id) => {
          seen.push(id);
        }}
      />,
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "文件" }));
    const items = document.querySelectorAll("[data-role='menubar-item']");
    expect(items.length).toBe(2);
    fireEvent.click(screen.getByRole("menuitem", { name: "新建" }));
    expect(seen).toEqual(["new"]);
  });

  test("禁用：面板里点不动的行落 aria-disabled + data-disabled", () => {
    render(<Menubar label="应用菜单" menus={MENUS} />);
    fireEvent.click(screen.getByRole("menuitem", { name: "文件" }));
    const open = screen.getByRole("menuitem", { name: "打开" });
    expect(open.getAttribute("aria-disabled")).toBe("true");
    expect(open.getAttribute("data-disabled")).toBe("");
  });

  test("选中项画行尾的勾（selectedId 命中那行）", () => {
    render(<Menubar label="应用菜单" menus={MENUS} selectedId="new" />);
    fireEvent.click(screen.getByRole("menuitem", { name: "文件" }));
    const item = document.querySelector("[data-role='menubar-item'][data-value='new']");
    expect(item?.querySelector("svg")).not.toBeNull();
  });
});
