// ToggleGroup 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { ToggleGroup, type ToggleGroupOption } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

const ALIGN_OPTIONS: readonly ToggleGroupOption[] = [
  { value: "start", label: "左对齐" },
  { value: "center", label: "居中" },
  { value: "end", label: "右对齐" },
  { value: "justify", label: "两端对齐（禁用）", disabled: true },
];

function ToggleGroupDemo(): ReactNode {
  const [single, setSingle] = useState<readonly string[]>(["start"]);
  const [multi, setMulti] = useState<readonly string[]>(["start", "end"]);
  return (
    <GalleryDemo
      name="ToggleGroup"
      note="一组共享同一份值的胶囊：一个 tab 停点，方向键在组内走位"
      states={["single（一颗）", "multiple（两颗）", "disabled（整组）"]}
    >
      <GalleryCell state="single（可交互）">
        <ToggleGroup
          label="文本对齐（单选）"
          options={ALIGN_OPTIONS}
          value={single}
          onChange={setSingle}
        />
      </GalleryCell>
      <GalleryCell state="multiple">
        <ToggleGroup
          label="文本对齐（多选）"
          options={ALIGN_OPTIONS}
          value={multi}
          onChange={setMulti}
          multiple
        />
      </GalleryCell>
      <GalleryCell state="disabled">
        <ToggleGroup
          label="文本对齐（禁用）"
          options={ALIGN_OPTIONS}
          value={["center"]}
          onChange={() => {}}
          disabled
        />
      </GalleryCell>
      <GalleryCell state="vertical">
        <ToggleGroup
          label="文本对齐（竖排）"
          options={ALIGN_OPTIONS}
          value={single}
          onChange={setSingle}
          orientation="vertical"
        />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "可选中胶囊组：一组共享同一份值的胶囊，方向键组内走位" };

/**
 * ToggleGroup 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <ToggleGroupDemo />;
};
