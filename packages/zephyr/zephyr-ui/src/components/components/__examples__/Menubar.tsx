// Menubar 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Menubar, type MenubarMenu } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

const MENUS: readonly MenubarMenu[] = [
  {
    value: "file",
    label: "文件",
    items: [
      { id: "new", label: "新建会话" },
      { id: "open", label: "打开…" },
      { type: "separator", id: "sep-1" },
      { id: "delete", label: "删除会话", danger: true },
    ],
  },
  {
    value: "edit",
    label: "编辑",
    items: [
      { id: "undo", label: "撤销" },
      { id: "redo", label: "重做", disabled: true },
    ],
  },
];

function MenubarDemo(): ReactNode {
  const [selected, setSelected] = useState("new");
  return (
    <GalleryDemo
      name="Menubar"
      note="桌面应用的菜单栏：点触发器打开面板（面板行与材质走上游 Menu 的表）"
      states={["closed", "open（点触发器）", "selected 行", "danger / disabled 行"]}
    >
      <GalleryCell state="可交互">
        <Menubar label="应用菜单" menus={MENUS} selectedId={selected} onSelect={setSelected} />
        <span data-role="gallery-echo">{`选中 ${selected}`}</span>
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "菜单栏：一排菜单，一个 tab 停点、方向键在菜单间移动" };

/**
 * Menubar 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <MenubarDemo />;
};
