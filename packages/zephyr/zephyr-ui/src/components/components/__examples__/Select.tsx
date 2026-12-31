// Select 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Select } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

const SELECT_OPTIONS = [
  { value: "day", label: "日" },
  { value: "week", label: "周" },
  { value: "month", label: "月", disabled: true },
];

function SelectDemo(): ReactNode {
  const [value, setValue] = useState<string | null>("week");
  return (
    <GalleryDemo
      name="Select"
      note="点击触发按钮打开浮层列表（popover 定位归 ui-sdk）；未选时显示 placeholder"
      states={["selected", "未选（placeholder）", "disabled", "focus-visible（Tab 聚焦）"]}
    >
      <GalleryCell state="可切换">
        <Select
          label="时间粒度"
          value={value}
          options={SELECT_OPTIONS}
          placeholder="选一个粒度"
          onChange={setValue}
        />
        <span data-role="gallery-echo">{value ?? "空"}</span>
      </GalleryCell>
      <GalleryCell state="未选（placeholder）">
        <Select
          label="时间粒度（未选）"
          value={null}
          options={SELECT_OPTIONS}
          placeholder="选一个粒度"
          onChange={() => {}}
        />
      </GalleryCell>
      <GalleryCell state="disabled">
        <Select
          label="时间粒度（禁用）"
          value="day"
          options={SELECT_OPTIONS}
          disabled
          onChange={() => {}}
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "下拉选择：触发按钮加浮层列表里选一项" };

/**
 * Select 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <SelectDemo />;
};
