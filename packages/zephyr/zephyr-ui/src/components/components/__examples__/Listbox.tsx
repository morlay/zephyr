// Listbox 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Listbox, type ListboxOption } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

const LISTBOX_OPTIONS: readonly ListboxOption[] = [
  { value: "day", label: "日" },
  { value: "week", label: "周" },
  { value: "month", label: "月", disabled: true },
];

function ListboxDemo(): ReactNode {
  const [granularity, setGranularity] = useState("week");
  return (
    <GalleryDemo
      name="Listbox"
      note="始终可见的选项列表：方向键、roving tabindex 与表单语义由 `@ui-sdk/react/listbox` 绑定"
      states={["selected", "单项 disabled", "整组 disabled", "focus-visible（Tab 聚焦）"]}
    >
      <GalleryCell state="可切换（含单项禁用）">
        <Listbox
          label="时间粒度"
          value={granularity}
          options={LISTBOX_OPTIONS}
          onChange={(next) => {
            if (next !== null) setGranularity(next);
          }}
        />
      </GalleryCell>
      <GalleryCell state="整组 disabled">
        <Listbox
          label="时间粒度（整组禁用）"
          value="week"
          options={LISTBOX_OPTIONS}
          disabled
          onChange={() => {}}
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "列表框：始终可见的一组选项里选一项" };

/**
 * Listbox 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = ListboxDemo;
