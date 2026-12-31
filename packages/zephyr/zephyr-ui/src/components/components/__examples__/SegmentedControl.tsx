// SegmentedControl 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { SegmentedControl, type SegmentedControlOption } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

type Segment = "day" | "week" | "month" | "quarter";

const SEGMENT_OPTIONS: readonly SegmentedControlOption<Segment>[] = [
  { value: "day", label: "日" },
  { value: "week", label: "周" },
  { value: "month", label: "月" },
  { value: "quarter", label: "季", disabled: true, title: "季度汇总暂不可选" },
];

const ALL_DISABLED_OPTIONS: readonly SegmentedControlOption<Segment>[] = [
  { value: "day", label: "日" },
  { value: "week", label: "周" },
];

function SegmentedDemo(): ReactNode {
  const [segment, setSegment] = useState<Segment>("week");
  return (
    <GalleryDemo
      name="SegmentedControl"
      note="等宽分段里恰好一段选中；方向键与 roving tabindex 由 ui-sdk 绑定"
      states={["selected", "单段 disabled", "整组 disabled", "focus-visible（Tab 聚焦）"]}
    >
      <GalleryCell state="selected / 可切换（含单段禁用）">
        <SegmentedControl
          label="时间粒度"
          value={segment}
          options={SEGMENT_OPTIONS}
          onChange={setSegment}
        />
      </GalleryCell>
      <GalleryCell state="整组 disabled">
        <SegmentedControl
          label="时间粒度（整组禁用）"
          value="week"
          options={ALL_DISABLED_OPTIONS}
          disabled
          onChange={() => {}}
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "分段控件：几个等宽段里恰好一个开着" };

/**
 * SegmentedControl 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = SegmentedDemo;
