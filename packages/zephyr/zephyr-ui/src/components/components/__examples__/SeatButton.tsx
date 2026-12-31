// SeatButton 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import type { ReactNode } from "react";
import { SeatButton } from "@morlay/zephyr-ui";
import { ChevronDown, Settings } from "lucide-react";

import { GalleryCell, GalleryDemo } from "./shared.tsx";

export const meta = { description: "座位按钮：工具行里的图标 + 文本胶囊，展开时保持底色" };

/**
 * SeatButton 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return (
    <GalleryDemo
      name="SeatButton"
      note="工具行里的座位：图标 + 文本 + 可选箭头；expanded 保持底色"
      states={["default", "expanded", "disabled", "aria-disabled（focusableWhenDisabled）"]}
    >
      <GalleryCell state="default">
        <SeatButton
          icon={<Settings size={16} strokeWidth={1.5} aria-hidden="true" />}
          label="默认座位"
        />
      </GalleryCell>
      <GalleryCell state="expanded">
        <SeatButton
          icon={<Settings size={16} strokeWidth={1.5} aria-hidden="true" />}
          label="展开座位"
          expanded
          aria-expanded
          chevron={<ChevronDown size={14} strokeWidth={1.5} aria-hidden="true" />}
        />
      </GalleryCell>
      <GalleryCell state="disabled">
        <SeatButton
          icon={<Settings size={16} strokeWidth={1.5} aria-hidden="true" />}
          label="禁用座位"
          disabled
        />
      </GalleryCell>
      <GalleryCell state="aria-disabled（focusableWhenDisabled）">
        <SeatButton
          icon={<Settings size={16} strokeWidth={1.5} aria-hidden="true" />}
          label="可聚焦禁用座位"
          disabled
          focusableWhenDisabled
        />
      </GalleryCell>
    </GalleryDemo>
  );
};
