// Calendar 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Calendar } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

const CALENDAR_LABELS = {
  previousLabel: "上一月",
  nextLabel: "下一月",
} as const;

function CalendarDemo(): ReactNode {
  const [value, setValue] = useState<string | null>("2026-03-14");
  return (
    <GalleryDemo
      name="Calendar"
      note="点一天选中、方向键走位、上一月 / 下一月翻页（月历是 role=grid）"
      states={["selected", "today（business 蓝字）", "outside（外月三级字色）", "disabled"]}
    >
      <GalleryCell state="可交互">
        <Calendar
          value={value}
          onChange={setValue}
          label="发布日期"
          locale="zh-CN"
          {...CALENDAR_LABELS}
        />
        <span data-role="gallery-echo">{value ?? "未选"}</span>
      </GalleryCell>
      <GalleryCell state="disabled">
        <Calendar
          value="2026-03-14"
          onChange={() => {}}
          label="发布日期（禁用）"
          locale="zh-CN"
          disabled
          {...CALENDAR_LABELS}
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "日历：一个月的日期网格，点一天选中、方向键走位翻月" };

/**
 * Calendar 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <CalendarDemo />;
};
