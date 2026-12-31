// Timeline 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { type ReactNode } from "react";
import { Timeline, type TimelineItemData } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

const TIMELINE_ITEMS: readonly TimelineItemData[] = [
  {
    value: "build",
    status: "complete",
    title: "构建完成",
    time: "09:10",
    description: "产物 412 KB",
  },
  {
    value: "test",
    status: "current",
    title: "跑测试",
    time: "09:20",
    description: "正在跑 12 个用例",
  },
  { value: "ship", title: "发布到预发环境", time: "09:40" },
];

function TimelineDemo(): ReactNode {
  return (
    <GalleryDemo
      name="Timeline"
      note="圆点 + 连接线 + 时间 / 标题 / 描述；状态走 data-complete / data-current / data-upcoming，最后一项由 data-last 收线"
      states={["complete", "current", "upcoming", "无描述"]}
    >
      <GalleryCell state="三种状态">
        <Timeline items={TIMELINE_ITEMS} />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "时间线：一列带状态圆点、连接线、时间与描述的事件" };

/**
 * Timeline 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <TimelineDemo />;
};
