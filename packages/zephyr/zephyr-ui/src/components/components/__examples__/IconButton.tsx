// IconButton 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import type { ReactNode } from "react";
import { IconButton } from "@morlay/zephyr-ui";
import { Search, Settings } from "lucide-react";

import { GalleryCell, GalleryDemo } from "./shared.tsx";

export const meta = { description: "图标按钮：只有图标的那一档按钮" };

/**
 * IconButton 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return (
    <GalleryDemo
      name="IconButton"
      note="只有图标，label 是唯一的无障碍名"
      states={["hover（悬停）", "focus-visible（Tab 聚焦）"]}
    >
      <GalleryCell state="default">
        <IconButton label="搜索">
          <Search size={16} strokeWidth={1.5} aria-hidden="true" />
        </IconButton>
        <IconButton label="设置">
          <Settings size={16} strokeWidth={1.5} aria-hidden="true" />
        </IconButton>
      </GalleryCell>
      <GalleryCell state="disabled">
        <IconButton label="搜索（禁用）" disabled>
          <Search size={16} strokeWidth={1.5} aria-hidden="true" />
        </IconButton>
      </GalleryCell>
      <GalleryCell state="aria-disabled（focusableWhenDisabled）">
        <IconButton label="设置（可聚焦禁用）" disabled focusableWhenDisabled>
          <Settings size={16} strokeWidth={1.5} aria-hidden="true" />
        </IconButton>
      </GalleryCell>
    </GalleryDemo>
  );
};
