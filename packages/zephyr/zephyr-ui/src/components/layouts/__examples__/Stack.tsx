// Stack 的状态矩阵示例（布局原语的示例住在布局旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import type { ReactNode } from "react";
import { Button, Stack, Text } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

import { blockStyle } from "./shared.css.ts";

export const meta = { description: "纵向列：间距档、内距档与描边区块" };

/**
 * Stack 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return (
    <GalleryDemo
      name="Stack"
      note="纵向列 + 间距档；boxed 卡片底座、pad 内距"
      states={["gap=8 / boxed / pad=card", "gap=4 / align=start"]}
    >
      <GalleryCell state="gap=8 / boxed / pad=card">
        <Stack gap={8} boxed pad="card" className={blockStyle}>
          <Text size="sm">第一项</Text>
          <Text size="sm">第二项</Text>
        </Stack>
      </GalleryCell>
      <GalleryCell state="gap=4 / align=start">
        <Stack gap={4} align="start">
          <Text size="sm" tone="secondary">
            说明文字
          </Text>
          <Button variant="outline" size="sm">
            动作
          </Button>
        </Stack>
      </GalleryCell>
    </GalleryDemo>
  );
};
