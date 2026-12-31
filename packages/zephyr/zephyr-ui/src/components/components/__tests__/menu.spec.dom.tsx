// 渲染层 + 行为：菜单的 `data-role`、数据行 / 组件行两种写法、选中与禁用、选中与关闭回调。

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import { describe, expect, test } from "@morlay/zephyr-ui/testing";
import {
  menuItemLabelStyle,
  menuItemRecipe,
  menuListStyle,
  menuStackedDescriptionStyle,
  menuStackedLabelStyle,
  menuStackedNameStyle,
} from "../Menu.css.ts";
import { Menu, MenuItemButton } from "../Menu.tsx";

interface Actions {
  readonly selects: string[];
  readonly closes: number[];
}

/** 一个受控的菜单容器：`open` 由本组件持有，回调记进 `actions`。 */
function Demo({
  actions,
  initialOpen = true,
  children,
}: {
  readonly actions: Actions;
  readonly initialOpen?: boolean;
  readonly children?: ReactNode;
}) {
  const [open, setOpen] = useState(initialOpen);
  return (
    <Menu
      open={open}
      align="end"
      selectedId="save-default"
      items={[
        { id: "save-default", label: "保存为默认" },
        { id: "save-as", label: "另存为", disabled: true },
        { type: "separator", id: "sep" },
        { type: "label", id: "more", text: "更多" },
        { id: "delete", label: "删除", danger: true },
      ]}
      onSelect={(id) => {
        actions.selects.push(id);
      }}
      onClose={() => {
        actions.closes.push(1);
        setOpen(false);
      }}
      anchor={
        <button
          type="button"
          onClick={() => {
            setOpen(true);
          }}
        >
          更多保存方式
        </button>
      }
    >
      {children}
    </Menu>
  );
}

describe("菜单渲染层", () => {
  test("带 description 的数据行落成两行：名称 + 说明（说明折行、不走上游的单行截断）", () => {
    render(
      <Menu
        open
        selectedId="coding"
        items={[
          {
            id: "coding",
            label: "编码模式",
            description:
              "功能完整的编码 Agent：文件、Shell、检索、联网等工具常驻，并注入工作区指引。",
          },
        ]}
        anchor={<button type="button">模式</button>}
      />,
    );
    const desc = screen.getByText(/功能完整的编码 Agent/u);
    const label = desc.parentElement;
    // 两行行走列排的文字列（`menuStackedLabelStyle`），不挂单行截断的 `menuItemLabelStyle`。
    expect(label?.className).toContain(menuStackedLabelStyle);
    expect(label?.className).not.toContain(menuItemLabelStyle);
    expect(label?.textContent).toContain("编码模式");
    // 名称与说明各有自己的类（折行规则在 `Menu.css.ts` 的 `menuStackedNameStyle` / `menuStackedDescriptionStyle`）。
    expect(label?.firstElementChild?.className).toContain(menuStackedNameStyle);
    expect(desc.className).toContain(menuStackedDescriptionStyle);
  });

  test("锚点照常渲染；打开时数据行按顺序落地，带 data-role 与上游类", () => {
    const actions: Actions = { selects: [], closes: [] };
    const { container } = render(<Demo actions={actions} />);
    const anchor = container.querySelector("[data-role='menu-anchor']");
    expect(anchor?.textContent).toBe("更多保存方式");
    const items = screen.getAllByRole("menuitem");
    expect(items.map((item) => item.textContent?.trim())).toEqual(["保存为默认", "另存为", "删除"]);
    for (const item of items) {
      expect(item.getAttribute("data-role")).toBe("menu-item");
      expect(item.className).toContain(menuItemRecipe.classNames.base);
    }
    expect(document.querySelector("[data-role='menu']")?.className).toContain(menuListStyle);
    expect(screen.getByRole("separator")).toBeTruthy();
    expect(screen.getByText("更多")).toBeTruthy();
  });

  test("选中行带勾；禁用行是 aria-disabled（不是原生 disabled）", () => {
    const actions: Actions = { selects: [], closes: [] };
    render(<Demo actions={actions} />);
    const selected = screen.getByRole("menuitem", { name: "保存为默认" });
    const check = selected.querySelector("svg[data-icon='lucide-check']");
    expect(check, "选中行尾部是 lucide 的 Check").not.toBeNull();
    expect(check?.getAttribute("aria-hidden"), "装饰性图标对无障碍隐藏").toBe("true");
    const disabled = screen.getByRole("menuitem", { name: "另存为" });
    expect(disabled.getAttribute("aria-disabled")).toBe("true");
    expect(disabled.hasAttribute("disabled")).toBe(false);
    expect(screen.getByRole("menuitem", { name: "删除" }).className).toContain(
      menuItemRecipe.classNames.variants.tone.danger ?? "",
    );
  });

  test("点数据行：回调带 id，菜单随后关闭", async () => {
    const actions: Actions = { selects: [], closes: [] };
    render(<Demo actions={actions} />);
    fireEvent.click(screen.getByRole("menuitem", { name: "保存为默认" }));
    expect(actions.selects).toEqual(["save-default"]);
    await waitFor(() => {
      expect(actions.closes.length).toBeGreaterThan(0);
    });
    await waitFor(() => {
      expect(screen.queryAllByRole("menuitem")).toEqual([]);
    });
  });

  test("组件行（MenuItemButton）：同一个角色，禁用行给出理由", () => {
    const actions: Actions = { selects: [], closes: [] };
    const picked: string[] = [];
    render(
      <Demo actions={actions}>
        <MenuItemButton
          onSelect={() => {
            picked.push("rename");
          }}
        >
          重命名
        </MenuItemButton>
        <MenuItemButton disabled disabledReason="还没有输入面" onSelect={() => {}}>
          导出
        </MenuItemButton>
      </Demo>,
    );
    const row = screen.getByRole("menuitem", { name: "重命名" });
    expect(row.getAttribute("data-role")).toBe("menu-item");
    expect(row.className).toContain(menuItemRecipe.classNames.base);
    const explained = screen.getByRole("menuitem", { name: "导出" });
    expect(explained.getAttribute("aria-disabled")).toBe("true");
    const reasonId = explained.getAttribute("aria-describedby");
    expect(document.getElementById(reasonId ?? "")?.textContent).toBe("还没有输入面");
    fireEvent.click(row);
    expect(picked).toEqual(["rename"]);
  });

  test("open=false 时没有菜单项；Escape 走 onClose", () => {
    const actions: Actions = { selects: [], closes: [] };
    render(<Demo actions={actions} initialOpen={false} />);
    expect(screen.queryAllByRole("menuitem")).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "更多保存方式" }));
    expect(screen.getAllByRole("menuitem").length).toBe(3);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(actions.closes.length).toBeGreaterThan(0);
  });

  test("指针移过的行带 data-highlighted（键盘 / 指针高亮的落点），破坏性行挂在同一个元素上", () => {
    const actions: Actions = { selects: [], closes: [] };
    render(<Demo actions={actions} />);
    const items = screen.getAllByRole("menuitem");
    const deleteRow = items[items.length - 1];
    if (deleteRow === undefined) throw new Error("没有删除行");
    fireEvent.pointerMove(deleteRow);
    expect(deleteRow.hasAttribute("data-highlighted")).toBe(true);
    // 高亮与破坏性行都是 recipe 的变体类（`highlighted` 吃 ui-sdk 的 state，`tone` 是我们的设计变体）。
    expect(deleteRow.className).toContain(
      menuItemRecipe.classNames.variants.highlighted.true ?? "",
    );
    expect(deleteRow.className).toContain(menuItemRecipe.classNames.variants.tone.danger ?? "");
    expect(items[0]?.hasAttribute("data-highlighted")).toBe(false);
    expect(items[0]?.className).not.toContain(
      menuItemRecipe.classNames.variants.highlighted.true ?? "highlighted-true",
    );
  });
});
