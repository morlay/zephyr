// MenuItemButton 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Button, Menu, MenuItemButton } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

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

export const meta = { description: "菜单项按钮：菜单里的一项动作行" };

/**
 * MenuItemButton 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return (
    <GalleryDemo
      name="MenuItemButton"
      note="组件行的菜单项：放进 Menu 的 children；禁用行可带原因"
      states={["default", "description", "disabled + disabledReason", "danger"]}
    >
      <GalleryCell state="常开菜单里的组件行（可点）">
        <ItemMenuDemo />
      </GalleryCell>
    </GalleryDemo>
  );
};
