// Rating 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { Rating } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

function RatingDemo(): ReactNode {
  const [value, setValue] = useState(3);
  return (
    <GalleryDemo
      name="Rating"
      note="点第 n 颗给 n 分；悬停预览与方向键走位归 ui-sdk（只读时根换成 role=img）"
      states={["filled", "empty", "readOnly", "disabled"]}
    >
      <GalleryCell state="可打分">
        <Rating value={value} onChange={setValue} label="满意度" />
        <span data-role="gallery-echo">{value}</span>
      </GalleryCell>
      <GalleryCell state="readOnly">
        <Rating value={4} onChange={() => {}} label="满意度（只读）" readOnly />
      </GalleryCell>
      <GalleryCell state="disabled">
        <Rating value={2} onChange={() => {}} label="满意度（禁用）" disabled />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "评分：一排星，点第 n 颗给 n 分" };

/**
 * Rating 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <RatingDemo />;
};
