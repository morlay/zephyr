// FileInput 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { useState, type ReactNode } from "react";
import { FileInput } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

const FILE_LABELS = {
  label: "把文件拖到这里",
  triggerLabel: "选择文件",
  removeLabel: "移除",
} as const;

function FileInputDemo(): ReactNode {
  const [files, setFiles] = useState<readonly File[]>([]);
  return (
    <GalleryDemo
      name="FileInput"
      note="拖放区带上游 DropZone 的卡片（1.5px 虚线、radius-lg）；选完文件在下面列出来，行尾能移除"
      states={["empty", "listed（有文件）", "disabled"]}
    >
      <GalleryCell state="可交互">
        <FileInput value={files} onChange={setFiles} multiple {...FILE_LABELS} />
        <span data-role="gallery-echo">{files.length === 0 ? "空" : files.length + " 个文件"}</span>
      </GalleryCell>
      <GalleryCell state="disabled">
        <FileInput value={[]} onChange={() => {}} disabled {...FILE_LABELS} />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "文件输入：拖放区 + 选文件 + 已选文件列表" };

/**
 * FileInput 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <FileInputDemo />;
};
