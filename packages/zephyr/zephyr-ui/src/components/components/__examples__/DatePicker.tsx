// DatePicker 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { DatePicker } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

const DATE_PICKER_LABELS = {
  triggerLabel: "打开日历",
  previousLabel: "上一月",
  nextLabel: "下一月",
} as const;

function DatePickerDemo(): ReactNode {
  const [value, setValue] = useState<string | null>("2026-03-14");
  return (
    <GalleryDemo
      name="DatePicker"
      note="点日历按钮打开浮层日历（popover 定位归 ui-sdk），点一天或直接打字都行"
      states={["selected", "empty（placeholder）", "disabled"]}
    >
      <GalleryCell state="可切换">
        <DatePicker
          value={value}
          onChange={setValue}
          label="截止日期"
          placeholder="选一个日期"
          locale="zh-CN"
          {...DATE_PICKER_LABELS}
        />
        <span data-role="gallery-echo">{value ?? "空"}</span>
      </GalleryCell>
      <GalleryCell state="empty（placeholder）">
        <DatePicker
          value={null}
          onChange={() => {}}
          label="截止日期（空）"
          placeholder="选一个日期"
          locale="zh-CN"
          {...DATE_PICKER_LABELS}
        />
      </GalleryCell>
      <GalleryCell state="disabled">
        <DatePicker
          value="2026-03-14"
          onChange={() => {}}
          label="截止日期（禁用）"
          locale="zh-CN"
          disabled
          {...DATE_PICKER_LABELS}
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "日期选择：输入框加弹出的日历选一天" };

/**
 * DatePicker 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <DatePickerDemo />;
};
