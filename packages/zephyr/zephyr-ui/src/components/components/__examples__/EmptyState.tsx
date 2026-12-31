// EmptyState 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { type ReactNode } from "react";
import { Button, EmptyState } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

export const meta = { description: "空态：居中的「这里没有东西」提示，可带说明与动作" };

/**
 * EmptyState 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return (
    <GalleryDemo
      name="EmptyState"
      note="空态：居中提示（可带说明与动作）"
      states={["default", "带动作"]}
    >
      <GalleryCell state="title + description">
        <EmptyState title="没有通知" description="新的消息会出现在这里" />
      </GalleryCell>
      <GalleryCell state="带动作">
        <EmptyState
          title="还没有会话"
          description="新建一个会话开始使用"
          action={
            <Button variant="outline" size="sm">
              新建会话
            </Button>
          }
        />
      </GalleryCell>
    </GalleryDemo>
  );
};
