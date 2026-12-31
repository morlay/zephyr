// Popover 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Popover } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

function PopoverDemo(): ReactNode {
  const [open, setOpen] = useState(false);
  return (
    <GalleryDemo
      name="Popover"
      note="点触发按钮打开浮层卡片（popover 定位归 ui-sdk）；关闭按钮、Escape 与外部点击都收起"
      states={["closed（初始）", "open（点击打开）", "disabled"]}
    >
      <GalleryCell state="可交互">
        <Popover
          open={open}
          onOpenChange={setOpen}
          trigger="筛选"
          triggerLabel="打开筛选条件"
          title="筛选条件"
          description="按状态过滤当前列表"
          closeLabel="关闭筛选条件"
        >
          <span>正文：只显示未读、且属于当前工作区的会话。</span>
        </Popover>
        <span data-role="gallery-echo">{open ? "打开" : "关着"}</span>
      </GalleryCell>
      <GalleryCell state="disabled">
        <Popover open={false} onOpenChange={() => {}} trigger="筛选（禁用）" disabled>
          <span>正文</span>
        </Popover>
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "弹出卡片：点触发器打开一张浮层卡片" };

/**
 * Popover 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <PopoverDemo />;
};
