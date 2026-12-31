// ListRowButton 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import type { ReactNode } from "react";
import { ListRowButton } from "@morlay/zephyr-ui";
import { ChevronDown, Search, Settings } from "lucide-react";

import { GalleryCell, GalleryDemo } from "./shared.tsx";
import { blockStyle } from "./shared.css.ts";

export const meta = { description: "列表行按钮：整行可点（行首状态 + 名称 + 行尾时间）" };

/**
 * ListRowButton 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return (
    <GalleryDemo
      name="ListRowButton"
      note="整行按钮：card（卡片行）/ panel（面板行）两档"
      states={[
        "hover（悬停）",
        "focus-visible（Tab 聚焦）",
        "disabled",
        "aria-disabled（focusableWhenDisabled）",
      ]}
    >
      <GalleryCell state="card">
        <ListRowButton
          variant="card"
          icon={<Search size={16} strokeWidth={1.5} aria-hidden="true" />}
          meta="2 分钟前"
          className={blockStyle}
        >
          卡片里的列表行
        </ListRowButton>
      </GalleryCell>
      <GalleryCell state="panel">
        <ListRowButton
          variant="panel"
          icon={<Settings size={16} strokeWidth={1.5} aria-hidden="true" />}
          meta={<ChevronDown size={14} strokeWidth={1.5} aria-hidden="true" />}
          className={blockStyle}
        >
          面板里的行按钮
        </ListRowButton>
      </GalleryCell>
      <GalleryCell state="disabled">
        <ListRowButton variant="card" disabled className={blockStyle}>
          禁用行
        </ListRowButton>
      </GalleryCell>
      <GalleryCell state="aria-disabled（focusableWhenDisabled）">
        <ListRowButton variant="card" disabled focusableWhenDisabled className={blockStyle}>
          可聚焦禁用行
        </ListRowButton>
      </GalleryCell>
    </GalleryDemo>
  );
};
