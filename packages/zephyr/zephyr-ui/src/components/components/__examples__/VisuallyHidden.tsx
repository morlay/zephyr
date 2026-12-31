// VisuallyHidden 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { type ReactNode } from "react";
import { Stack, Text, VisuallyHidden } from "@morlay/zephyr-ui";

import { GalleryCell, GalleryDemo } from "./shared.tsx";

export const meta = { description: "无障碍隐藏文本：只给读屏的一句话，视觉上不占位" };

/**
 * VisuallyHidden 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return (
    <GalleryDemo
      name="VisuallyHidden"
      note="屏幕阅读器可读、视觉不占位（图标按钮旁的状态说明用它）"
      states={["与可见文本并用"]}
    >
      <GalleryCell state="可见文本 + 隐藏说明">
        <Stack gap={2}>
          <Text size="sm">保存成功</Text>
          <VisuallyHidden>已保存到本地，共 3 处改动</VisuallyHidden>
        </Stack>
      </GalleryCell>
    </GalleryDemo>
  );
};
