// ImageCropper 的状态矩阵示例（住在组件旁边：`__examples__` 是示例，不是生产面）。
// 由 gallery 的 `import.meta.glob` 自动收集（键是文件名）；不手写名单。
import { type ReactNode } from "react";
import { ImageCropper } from "@morlay/zephyr-ui";
import { GalleryCell, GalleryDemo } from "./shared.tsx";

const SAMPLE_IMAGE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64'%3E%3Crect width='64' height='64' fill='%23708ca8'/%3E%3Ccircle cx='32' cy='32' r='18' fill='%23e8c07d'/%3E%3C/svg%3E";

const CROPPER_LABELS = {
  zoomLabel: "缩放",
  rotateLabel: "旋转",
  flipLabel: "翻转",
} as const;

function ImageCropperDemo(): ReactNode {
  return (
    <GalleryDemo
      name="ImageCropper"
      note="裁剪框可拖可缩放（8 个把手），三分线在拖动时出现；下面是缩放滑块与旋转 / 翻转"
      states={["loading（裁剪框 hidden）", "ready（图片加载后）", "disabled"]}
    >
      <GalleryCell state="可裁剪">
        <ImageCropper src={SAMPLE_IMAGE} label="裁剪区域" {...CROPPER_LABELS} />
      </GalleryCell>
      <GalleryCell state="disabled">
        <ImageCropper src={SAMPLE_IMAGE} label="裁剪区域（禁用）" disabled {...CROPPER_LABELS} />
      </GalleryCell>
    </GalleryDemo>
  );
}

export const meta = { description: "图片裁剪：可拖动缩放的裁剪框，带缩放滑块与旋转翻转" };

/**
 * ImageCropper 的示例（命名导出 `example`，gallery 的详情页渲染它）。
 * @returns 这一件的状态矩阵卡片。
 */
export const example = (): ReactNode => {
  return <ImageCropperDemo />;
};
