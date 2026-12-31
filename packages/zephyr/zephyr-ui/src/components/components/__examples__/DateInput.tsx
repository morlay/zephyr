// DateInput 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { DateInput } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

function DateInputDemo(): ReactNode {
  const [value, setValue] = useState<string | null>("2026-03-14");
  return (
    <GalleryDemo
      name="DateInput"
      note="分段输入：方向键与数字键入按段走位（每段是 spinbutton），整值随表单提交"
      states={["filled", "empty（data-empty）", "disabled"]}
    >
      <GalleryCell state="可输入">
        <DateInput value={value} onChange={setValue} label="开始日期" locale="zh-CN" />
        <span data-role="gallery-echo">{value ?? "空"}</span>
      </GalleryCell>
      <GalleryCell state="empty">
        <DateInput value={null} onChange={() => {}} label="开始日期（空）" locale="zh-CN" />
      </GalleryCell>
      <GalleryCell state="disabled">
        <DateInput
          value="2026-03-14"
          onChange={() => {}}
          label="开始日期（禁用）"
          locale="zh-CN"
          disabled
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "日期输入：年 / 月 / 日分段输入，方向键与数字键入按段走位" };

/**
 * DateInput 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <DateInputDemo />;
};
