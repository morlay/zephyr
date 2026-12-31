// Separator 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { type ReactNode } from "react";
import { Row, Separator, Text } from "@morlay/zephyr-ui";

import { GalleryCell, GalleryDemo } from "./shared.tsx";
import { blockStyle } from "./shared.css.ts";

function SeparatorDemo(): ReactNode {
  return (
    <GalleryDemo
      name="Separator"
      note="分隔线：0.5px 的 --dsw-alias-border-l2；decorative 只把 role 置 none（视觉不变）"
      states={["horizontal", "vertical", "decorative"]}
    >
      <GalleryCell state="horizontal">
        <div className={blockStyle}>
          <Text size="sm">上半块</Text>
          <Separator />
          <Text size="sm">下半块</Text>
        </div>
      </GalleryCell>
      <GalleryCell state="vertical">
        <Row gap={8} align="center">
          <Text size="sm">左</Text>
          <Separator orientation="vertical" />
          <Text size="sm">右</Text>
        </Row>
      </GalleryCell>
      <GalleryCell state="decorative（读屏跳过）">
        <div className={blockStyle}>
          <Separator decorative />
        </div>
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "分隔线：两组内容之间的一条线" };

/**
 * Separator 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = SeparatorDemo;
