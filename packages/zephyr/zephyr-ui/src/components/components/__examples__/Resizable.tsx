// Resizable 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { type ReactNode } from "react";
import { Resizable, Text, type ResizablePanelData } from "@morlay/zephyr-ui";

import { GalleryCell, GalleryDemo } from "./shared.tsx";
import { blockStyle } from "./shared.css.ts";

const PANELS: readonly ResizablePanelData[] = [
  {
    id: "gallery-nav",
    defaultSize: 30,
    minSize: 20,
    children: (
      <Text size="sm" tone="secondary">
        导航栏
      </Text>
    ),
  },
  {
    id: "gallery-main",
    children: (
      <Text size="sm" tone="secondary">
        正文（拖中间的把手调宽窄）
      </Text>
    ),
  },
];

function ResizableDemo(): ReactNode {
  return (
    <GalleryDemo
      name="Resizable"
      note="拖中间的把手调宽窄（也支持方向键与 Enter 收合）；面板尺寸由 ui-sdk 的内联样式给"
      states={["horizontal", "vertical", "disabled"]}
    >
      <GalleryCell state="horizontal">
        <div className={blockStyle}>
          <Resizable panels={PANELS} orientation="horizontal" />
        </div>
      </GalleryCell>
      <GalleryCell state="vertical">
        <div className={blockStyle}>
          <Resizable panels={PANELS} orientation="vertical" />
        </div>
      </GalleryCell>
      <GalleryCell state="disabled">
        <div className={blockStyle}>
          <Resizable panels={PANELS} disabled />
        </div>
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "可调分栏：面板之间的把手能拖、也能按方向键调" };

/**
 * Resizable 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <ResizableDemo />;
};
