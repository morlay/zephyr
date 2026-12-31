// Spinner 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { type ReactNode } from "react";
import { Spinner, Text } from "@morlay/zephyr-ui";

import { GalleryCell, GalleryDemo } from "./shared.tsx";

export const meta = { description: "加载指示：一个转动的环" };

/**
 * Spinner 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return (
    <GalleryDemo name="Spinner" note="加载指示：role=status + 无障碍名" states={["loading"]}>
      <GalleryCell state="default">
        <Spinner label="正在加载" />
        <Text size="sm" tone="secondary">
          正在加载…
        </Text>
      </GalleryCell>
    </GalleryDemo>
  );
};
