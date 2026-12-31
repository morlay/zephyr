// Tag 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { type ReactNode } from "react";
import { Tag, type TagTone } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

const TAG_TONES: readonly TagTone[] = [
  "outline",
  "solid",
  "neutral",
  "quiet",
  "success",
  "info",
  "warning",
  "danger",
];

export const meta = { description: "标签：只读胶囊，八档配色" };

/**
 * Tag 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return (
    <GalleryDemo name="Tag" note="只读胶囊：八档配色（data-tone 落 DOM）" states={TAG_TONES}>
      <GalleryCell state="八档 tone">
        {TAG_TONES.map((tone) => (
          <Tag key={tone} tone={tone}>
            {tone}
          </Tag>
        ))}
      </GalleryCell>
    </GalleryDemo>
  );
};
