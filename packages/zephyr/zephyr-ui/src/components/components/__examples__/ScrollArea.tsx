// ScrollArea 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { type ReactNode } from "react";
import { ScrollArea } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

function ScrollAreaDemo(): ReactNode {
  const rows = Array.from({ length: 12 }, (_, index) => `第 ${index + 1} 行 · 滚动区里的内容`);
  return (
    <GalleryDemo
      name="ScrollArea"
      note="视口内滚动，滚动条由 ui-sdk 画在视口边缘（悬停或滚动时出现）"
      states={["hover（悬停可见）", "always（始终可见）"]}
    >
      <GalleryCell state="hover">
        <ScrollArea label="会话记录（悬停可见）" maxHeight={140}>
          {rows.map((row) => (
            <span key={row}>{row}</span>
          ))}
        </ScrollArea>
      </GalleryCell>
      <GalleryCell state="always">
        <ScrollArea label="会话记录（始终可见）" type="always" maxHeight={140}>
          {rows.map((row) => (
            <span key={row}>{row}</span>
          ))}
        </ScrollArea>
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "滚动区：自带滚动条的容器" };

/**
 * ScrollArea 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <ScrollAreaDemo />;
};
