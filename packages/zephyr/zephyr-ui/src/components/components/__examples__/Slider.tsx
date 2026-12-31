// Slider 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Slider } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

function SliderDemo(): ReactNode {
  const [value, setValue] = useState(3);
  return (
    <GalleryDemo
      name="Slider"
      note="单值滑块：拖动或方向键步进（focus 在那个原生 range 上）"
      states={["default", "showValue", "disabled"]}
    >
      <GalleryCell state="可拖动">
        <Slider value={value} onChange={setValue} min={0} max={10} label="并发数" showValue />
        <span data-role="gallery-echo">{value}</span>
      </GalleryCell>
      <GalleryCell state="disabled">
        <Slider
          value={3}
          onChange={() => {}}
          min={0}
          max={10}
          label="并发数（禁用）"
          disabled
          showValue
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "滑块：在一条轨道上拖一个滑块取值" };

/**
 * Slider 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <SliderDemo />;
};
