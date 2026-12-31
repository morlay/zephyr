// Waterfall 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { type WaterfallItem, Waterfall } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

const TRACE: readonly WaterfallItem[] = [
  {
    value: "checkout",
    label: "POST /checkout",
    start: 0,
    duration: 920,
    children: [
      { value: "auth", label: "auth.verify", start: 12, duration: 64 },
      {
        value: "cart",
        label: "cart.load",
        start: 80,
        duration: 310,
        children: [{ value: "cart-db", label: "db.query carts", start: 96, duration: 140 }],
      },
    ],
  },
  { value: "script", label: "app.js", start: 340, duration: 410 },
];

function WaterfallDemo(): ReactNode {
  const [expanded, setExpanded] = useState<readonly string[]>(["checkout"]);
  const [value, setValue] = useState<string | null>(null);
  return (
    <GalleryDemo
      name="Waterfall"
      note="条的位置与长度读 ui-sdk 写的 --waterfall-start / --waterfall-size"
      states={["expanded / collapsed", "selected", "刻度"]}
    >
      <GalleryCell state="可交互">
        <Waterfall
          label="网络请求"
          items={TRACE}
          expanded={expanded}
          onExpandedChange={setExpanded}
          value={value}
          onValueChange={setValue}
          nameLabel="名称"
          timelineLabel="时间轴"
        />
        <span data-role="gallery-echo">{value === null ? "未选" : `选中 ${value}`}</span>
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "瀑布图：共享一条时间轴的 span 行，每行一支落在时间轴上的条" };

/**
 * Waterfall 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <WaterfallDemo />;
};
