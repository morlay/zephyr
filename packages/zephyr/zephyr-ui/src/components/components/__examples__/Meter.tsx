// Meter 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { type ReactNode } from "react";
import { Meter } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

function MeterDemo(): ReactNode {
  return (
    <GalleryDemo
      name="Meter"
      note="量值条：已知范围内的读数（role=meter），min / max 自定义范围"
      states={["default", "自定义范围（0–200）", "showValue"]}
    >
      <GalleryCell state="default">
        <Meter value={30} label="磁盘占用" showValue />
      </GalleryCell>
      <GalleryCell state="自定义范围">
        <Meter value={60} min={0} max={200} label="配额（GB）" showValue />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "量值条：已知范围内的读数（磁盘占用、配额这类）" };

/**
 * Meter 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <MeterDemo />;
};
