// Menu 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Button, Menu, MenuItemButton, type MenuEntry } from "@morlay/zephyr-ui";
import { Settings } from "lucide-react";

import { GalleryCell, GalleryDemo } from "./shared.tsx";

const MENU_ITEMS: readonly MenuEntry[] = [
  { id: "copy", label: "复制", description: "复制到剪贴板" },
  { id: "rename", label: "重命名" },
  { type: "separator", id: "sep" },
  { type: "label", id: "more", text: "更多" },
  { id: "archive", label: "归档", disabled: true },
  { id: "delete", label: "删除", danger: true },
];

const ANCHOR_ITEMS: readonly MenuEntry[] = [
  { id: "save-default", label: "保存为默认" },
  { id: "save-as", label: "另存为" },
];

function DataMenuDemo(): ReactNode {
  const [open, setOpen] = useState(false);
  return (
    <Menu
      open={open}
      selectedId="copy"
      items={MENU_ITEMS}
      onSelect={() => {
        setOpen(false);
      }}
      onClose={() => {
        setOpen(false);
      }}
      anchor={
        <Button
          variant="outline"
          icon={<Settings size={16} strokeWidth={1.5} aria-hidden="true" />}
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
          }}
        >
          打开数据行菜单
        </Button>
      }
    />
  );
}

function ItemMenuDemo(): ReactNode {
  const [open, setOpen] = useState(false);
  return (
    <Menu
      open={open}
      onClose={() => {
        setOpen(false);
      }}
      anchor={
        <Button
          variant="outline"
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
          }}
        >
          打开组件行菜单
        </Button>
      }
    >
      <MenuItemButton
        description="带第二行说明的两行行"
        onSelect={() => {
          setOpen(false);
        }}
      >
        新建对话
      </MenuItemButton>
      <MenuItemButton disabled disabledReason="需要先登录" onSelect={() => {}}>
        归档
      </MenuItemButton>
      <MenuItemButton
        danger
        onSelect={() => {
          setOpen(false);
        }}
      >
        删除工作区
      </MenuItemButton>
    </Menu>
  );
}

export const meta = { description: "下拉菜单：挂在锚点上的动作清单" };

/**
 * Menu 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return (
    <GalleryDemo
      name="Menu"
      note="点击打开：选中 / 禁用 / 破坏性 / 分隔线 / 分组标题都在一份数据里"
      states={["closed（初始）", "open（点击打开）", "selected", "disabled", "danger"]}
    >
      <GalleryCell state="数据行菜单（可交互）">
        <DataMenuDemo />
      </GalleryCell>
      <GalleryCell state="组件行菜单（MenuItemButton，可交互）">
        <ItemMenuDemo />
      </GalleryCell>
      <GalleryCell state="open（常开，只看长相）">
        <Menu
          open
          anchor={
            <Button variant="outline" size="sm" aria-expanded>
              常开菜单
            </Button>
          }
          selectedId="save-default"
          items={ANCHOR_ITEMS}
        />
      </GalleryCell>
    </GalleryDemo>
  );
};
