// Drawer 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Drawer } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

function DrawerDemo(): ReactNode {
  const [open, setOpen] = useState(false);
  return (
    <GalleryDemo
      name="Drawer"
      note="点触发器打开：焦点陷阱、Escape、点遮罩与滑动都归 ui-sdk"
      states={["closed（初始）", "open（点击打开）", "close 按钮"]}
    >
      <GalleryCell state="可交互">
        <Drawer
          open={open}
          onOpenChange={setOpen}
          trigger="筛选"
          title="筛选条件"
          description="按状态过滤当前列表"
          closeLabel="完成"
        >
          <span>正文：只显示未读、且属于当前工作区的会话。</span>
        </Drawer>
        <span data-role="gallery-echo">{open ? "打开" : "关着"}</span>
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "抽屉：从一条边滑出来的面板（标题 / 正文 / 关闭）" };

/**
 * Drawer 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <DrawerDemo />;
};
