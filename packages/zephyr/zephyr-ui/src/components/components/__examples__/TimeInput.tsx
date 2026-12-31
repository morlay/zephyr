// TimeInput 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { TimeInput } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

function TimeInputDemo(): ReactNode {
  const [time, setTime] = useState<string | null>("14:30");
  return (
    <GalleryDemo
      name="TimeInput"
      note="时间输入：时分两段（可选秒），方向键与数字键入按段走位，范围与制式归 ui-sdk"
      states={["default", "带秒", "disabled", "focus-visible（Tab 聚焦）"]}
    >
      <GalleryCell state="可输入（24 小时制）">
        <TimeInput label="开会时间" value={time} hourCycle={24} onChange={setTime} />
        <span data-role="gallery-echo">{time ?? "空"}</span>
      </GalleryCell>
      <GalleryCell state="带秒（granularity=second）">
        <TimeInput
          label="开会时间（带秒）"
          value="09:05:30"
          granularity="second"
          hourCycle={24}
          onChange={() => {}}
        />
      </GalleryCell>
      <GalleryCell state="disabled">
        <TimeInput
          label="开会时间（禁用）"
          value="14:30"
          hourCycle={24}
          disabled
          onChange={() => {}}
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "时间输入：时 / 分（可选秒）分段输入" };

/**
 * TimeInput 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = TimeInputDemo;
