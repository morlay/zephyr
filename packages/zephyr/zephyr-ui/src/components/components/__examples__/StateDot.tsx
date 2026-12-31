// StateDot 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { type ReactNode } from "react";
import { StateDot, type StateDotState } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

const DOT_STATES: readonly StateDotState[] = ["done", "warning", "error", "idle"];

export const meta = { description: "状态点：10px 的实心圆，颜色说状态" };

/**
 * StateDot 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return (
    <GalleryDemo
      name="StateDot"
      note="状态点：10px 槽位里 6px 实心圆，非交互（aria-hidden）"
      states={DOT_STATES}
    >
      <GalleryCell state="四档语义色">
        {DOT_STATES.map((state) => (
          <StateDot key={state} state={state} />
        ))}
      </GalleryCell>
      <GalleryCell state="size=16">
        {DOT_STATES.map((state) => (
          <StateDot key={state} state={state} size={16} />
        ))}
      </GalleryCell>
    </GalleryDemo>
  );
};
