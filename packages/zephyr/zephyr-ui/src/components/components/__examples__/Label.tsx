// Label 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { type ReactNode } from "react";
import { Input, Label } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

function LabelDemo(): ReactNode {
  return (
    <GalleryDemo
      name="Label"
      note="标签：13px / 20px / 500 主字色；for 指向控件（点它激活控件）"
      states={["与控件关联"]}
    >
      <GalleryCell state="标签 + 输入框">
        <Label htmlFor="gallery-label-input">会话标题</Label>
        <Input id="gallery-label-input" placeholder="未命名会话" onChange={() => {}} />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "标签：给控件命名的文字，靠 htmlFor 指向控件" };

/**
 * Label 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = LabelDemo;
