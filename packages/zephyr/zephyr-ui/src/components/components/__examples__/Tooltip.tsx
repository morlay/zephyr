// Tooltip 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { type ReactNode } from "react";
import { Button, IconButton, Tooltip } from "@morlay/zephyr-ui";
import { RefreshCw, Search } from "lucide-react";

import { GalleryCell, GalleryDemo } from "./shared.tsx";

export const meta = { description: "气泡提示：悬停或聚焦时挂在锚点旁的一句话" };

/**
 * Tooltip 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return (
    <GalleryDemo
      name="Tooltip"
      note="悬停或键盘聚焦锚点出现气泡；四个方向"
      states={["hover（悬停）", "focus-visible（Tab 聚焦）", "disabled（不弹）"]}
    >
      <GalleryCell state="side=top / right">
        <Tooltip label="重试" side="top">
          <IconButton label="重试">
            <RefreshCw size={16} strokeWidth={1.5} aria-hidden="true" />
          </IconButton>
        </Tooltip>
        <Tooltip label="搜索（右侧气泡）" side="right">
          <IconButton label="搜索">
            <Search size={16} strokeWidth={1.5} aria-hidden="true" />
          </IconButton>
        </Tooltip>
      </GalleryCell>
      <GalleryCell state="disabled（不弹）">
        <Tooltip label="不会出现" side="bottom" disabled>
          <Button variant="outline" size="sm">
            提示已禁用
          </Button>
        </Tooltip>
      </GalleryCell>
    </GalleryDemo>
  );
};
