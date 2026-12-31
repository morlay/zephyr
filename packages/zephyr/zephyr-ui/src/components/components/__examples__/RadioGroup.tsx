// RadioGroup 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { RadioGroup, type RadioGroupOption } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

const RADIO_OPTIONS: readonly RadioGroupOption[] = [
  { value: "day", label: "日", description: "按天汇总" },
  { value: "week", label: "周" },
  { value: "month", label: "月", disabled: true },
];

const RADIO_ALL_DISABLED: readonly RadioGroupOption[] = [
  { value: "day", label: "日" },
  { value: "week", label: "周" },
];

function RadioGroupDemo(): ReactNode {
  const [granularity, setGranularity] = useState("week");
  return (
    <GalleryDemo
      name="RadioGroup"
      note="单选：选项行 + 圆点，行可带灰色描述；方向键与 roving tabindex 由 ui-sdk 绑定"
      states={["selected", "单选项 disabled", "整组 disabled", "focus-visible（Tab 聚焦）"]}
    >
      <GalleryCell state="可切换（含单选项禁用）">
        <RadioGroup
          label="时间粒度"
          value={granularity}
          options={RADIO_OPTIONS}
          onChange={setGranularity}
        />
      </GalleryCell>
      <GalleryCell state="整组 disabled">
        <RadioGroup
          label="时间粒度（整组禁用）"
          value="week"
          options={RADIO_ALL_DISABLED}
          disabled
          onChange={() => {}}
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "单选组：一组选项里恰好一个选中" };

/**
 * RadioGroup 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = RadioGroupDemo;
