// ColorPicker 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { ColorPicker } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

const COLOR_LABELS = {
  label: "饱和度与明度",
  hueLabel: "色相",
  inputLabel: "颜色值",
} as const;

function ColorPickerDemo(): ReactNode {
  const [value, setValue] = useState("hsl(210 80% 50%)");
  return (
    <GalleryDemo
      name="ColorPicker"
      note="拖色域取饱和度 / 明度，拖色相滑块换色，也可以在文本框里敲颜色后回车"
      states={["default", "disabled"]}
    >
      <GalleryCell state="可调整">
        <ColorPicker value={value} onChange={setValue} {...COLOR_LABELS} />
        <span data-role="gallery-echo">{value}</span>
      </GalleryCell>
      <GalleryCell state="disabled">
        <ColorPicker value={value} onChange={() => {}} disabled {...COLOR_LABELS} />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "颜色选择：色域 + 色相滑块 + 十六进制文本框" };

/**
 * ColorPicker 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <ColorPickerDemo />;
};
