// Progress 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { type ReactNode } from "react";
import { Progress } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

function ProgressDemo(): ReactNode {
  return (
    <GalleryDemo
      name="Progress"
      note="进度条：value=null 是不定态（来回扫的一段），带数值时右侧显示百分比"
      states={["indeterminate", "progressing", "complete", "showValue"]}
    >
      <GalleryCell state="indeterminate">
        <Progress value={null} label="正在准备环境" />
      </GalleryCell>
      <GalleryCell state="progressing（带数值）">
        <Progress value={40} label="上传中" showValue />
      </GalleryCell>
      <GalleryCell state="complete">
        <Progress value={100} label="已完成" showValue />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "进度条：一项任务的完成量，值缺省时是不定态" };

/**
 * Progress 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <ProgressDemo />;
};
