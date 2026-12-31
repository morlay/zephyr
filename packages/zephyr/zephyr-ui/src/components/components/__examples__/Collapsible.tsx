// Collapsible 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Collapsible } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

function CollapsibleDemo(): ReactNode {
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(true);
  return (
    <GalleryDemo
      name="Collapsible"
      note="一行触发器 + 一个折叠体：点触发器开合"
      states={["closed", "open", "disabled"]}
    >
      <GalleryCell state="可交互">
        <Collapsible open={open} onOpenChange={setOpen} trigger="高级选项">
          <span>折叠体：超时 30 秒、重试 2 次。</span>
        </Collapsible>
      </GalleryCell>
      <GalleryCell state="open（初始展开）">
        <Collapsible open={opened} onOpenChange={setOpened} trigger="已展开的块">
          <span>折叠体：一进来就看得见。</span>
        </Collapsible>
      </GalleryCell>
      <GalleryCell state="disabled">
        <Collapsible open={false} onOpenChange={() => {}} trigger="禁用的块" disabled>
          <span>不该看到</span>
        </Collapsible>
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "折叠区块：一块内容能收起展开" };

/**
 * Collapsible 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <CollapsibleDemo />;
};
