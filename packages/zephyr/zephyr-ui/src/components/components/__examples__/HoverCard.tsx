// HoverCard 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { type ReactNode } from "react";
import { HoverCard } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

function HoverCardDemo(): ReactNode {
  return (
    <GalleryDemo
      name="HoverCard"
      note="指针或键盘焦点停在触发按钮上弹出卡片（delay 600ms）；禁用时不弹"
      states={["hover / focus-visible", "disabled"]}
    >
      <GalleryCell state="悬停 / 聚焦触发器">
        <HoverCard trigger="@ada" triggerLabel="Ada Lovelace 的资料">
          <span>Ada Lovelace：第一个程序员。</span>
        </HoverCard>
      </GalleryCell>
      <GalleryCell state="disabled">
        <HoverCard trigger="@grace" disabled>
          <span>不该弹出</span>
        </HoverCard>
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "悬停卡：指针或焦点停在触发器上时浮出一张预览卡" };

/**
 * HoverCard 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <HoverCardDemo />;
};
