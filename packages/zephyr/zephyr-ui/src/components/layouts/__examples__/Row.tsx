// Row 的状态矩阵示例（布局原语的示例住在布局旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import type { ReactNode } from "react";
import { Button, Row, Text } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

import { blockStyle } from "./shared.css.ts";

export const meta = { description: "横向行：间距档、对齐、换行与两侧分布" };

/**
 * Row 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return (
    <GalleryDemo
      name="Row"
      note="横向行 + 间距档 + 对齐 + 换行 + push"
      states={["gap=8 / align=center", "justify=between / wrap", "push"]}
    >
      <GalleryCell state="gap=8 / align=center">
        <Row gap={8} align="center">
          <Text size="sm">左列文本</Text>
          <Button variant="ghost" size="sm">
            次动作
          </Button>
        </Row>
      </GalleryCell>
      <GalleryCell state="justify=between / wrap">
        <Row gap={8} justify="between" wrap className={blockStyle}>
          <Text size="sm">标题行左侧</Text>
          <Text size="sm" tone="tertiary">
            右侧计数
          </Text>
        </Row>
      </GalleryCell>
      <GalleryCell state="push（推到行尾）">
        <Row gap={8} push>
          <Text size="sm">左</Text>
          <Button variant="outline" size="sm">
            推到行尾
          </Button>
        </Row>
      </GalleryCell>
    </GalleryDemo>
  );
};
