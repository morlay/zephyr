// Checkbox 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Checkbox } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

function CheckboxDemo(): ReactNode {
  const [remember, setRemember] = useState(true);
  return (
    <GalleryDemo
      name="Checkbox"
      note="受控勾选：label 必填（可见文本 + 无障碍名），三态含 indeterminate"
      states={["checked", "unchecked", "indeterminate", "disabled", "focus-visible（Tab 聚焦）"]}
    >
      <GalleryCell state="可点击">
        <Checkbox checked={remember} label="记住这次选择" onChange={setRemember} />
        <span data-role="gallery-echo">{remember ? "已勾选" : "未勾选"}</span>
      </GalleryCell>
      <GalleryCell state="未勾选">
        <Checkbox checked={false} label="不同步到其它会话" onChange={() => {}} />
      </GalleryCell>
      <GalleryCell state="indeterminate（部分勾选）">
        <Checkbox checked={false} indeterminate label="全选（部分）" onChange={() => {}} />
      </GalleryCell>
      <GalleryCell state="disabled">
        <Checkbox checked disabled label="锁死的勾选" onChange={() => {}} />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "勾选框：受控的选中与半选状态，标签必填" };

/**
 * Checkbox 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = CheckboxDemo;
