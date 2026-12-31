// 图片裁剪：一张图 + 可拖动 / 缩放的裁剪框（8 个把手 + 三分线），下面一条缩放滑块与旋转 / 翻转按钮。
// 框的拖动与缩放、方向键 / +− 键、滚轮缩放、旋转 / 翻转、`role=slider` 的裁剪区与把手值都由
// `@ui-sdk/react/image-cropper` 绑定；`src` 由调用方给，裁出来的框在 `onCropChange` 里（图片加载完
// 才有值）。
// 视觉在 `ImageCropper.css.ts`（slotsRecipe 的 `dragging` / `disabled` / `position` 变体吃 part state）。

import type { ReactNode } from "react";
import {
  ImageCropper as UiImageCropper,
  ImageCropperFlip,
  ImageCropperGrid,
  ImageCropperHandle,
  ImageCropperImage,
  ImageCropperRotate,
  ImageCropperSelection,
  ImageCropperViewport,
  ImageCropperZoom,
} from "@ui-sdk/react/image-cropper";
import { classes } from "../classes.ts";
import { imageCropperControlsStyle, imageCropperRecipe } from "./ImageCropper.css.ts";

/** 裁剪框的八个把手（ui-sdk 的 position 值）。 */
const HANDLES = ["n", "ne", "e", "se", "s", "sw", "w", "nw"] as const;

export interface ImageCropperProps {
  /** 图片地址（通常是对象 URL）。 */
  src: string;
  /** 裁剪区的无障碍名（本地化，由渲染点给；ui-sdk 默认是英文的 "Crop"）。 */
  label: string;
  /** 缩放滑块的无障碍名（本地化，由渲染点给）。 */
  zoomLabel: string;
  /** 旋转按钮的文案（也是它的无障碍名，本地化）。 */
  rotateLabel: string;
  /** 翻转按钮的文案（也是它的无障碍名，本地化）。 */
  flipLabel: string;
  /** 裁剪框的宽高比（如 `1` 是正方形）。 */
  aspectRatio?: number | undefined;
  /** 是否拒绝调整。 */
  disabled?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个图片裁剪器。
 * @param props - 图片地址、四处本地化文案与宽高比。
 * @returns 视口（图片 + 裁剪框）与控件行（缩放 / 旋转 / 翻转）。
 */
export function ImageCropper({
  src,
  label,
  zoomLabel,
  rotateLabel,
  flipLabel,
  aspectRatio,
  disabled = false,
  className,
}: ImageCropperProps): ReactNode {
  return (
    <UiImageCropper
      src={src}
      {...(aspectRatio === undefined ? {} : { aspectRatio })}
      disabled={disabled}
      data-role="image-cropper"
      className={classes(imageCropperRecipe().root, className)}
    >
      <ImageCropperViewport className={imageCropperRecipe().viewport}>
        <ImageCropperImage className={imageCropperRecipe().image} />
        <ImageCropperSelection
          aria-label={label}
          data-role="image-cropper-selection"
          className={(state) => imageCropperRecipe({ disabled: state.disabled }).selection}
        >
          <ImageCropperGrid
            className={(state) => imageCropperRecipe({ dragging: state.dragging }).grid}
          />
          {HANDLES.map((position) => (
            <ImageCropperHandle
              key={position}
              position={position}
              data-role="image-cropper-handle"
              className={(state) =>
                imageCropperRecipe({ position: state.position, disabled: state.disabled }).handle
              }
            />
          ))}
        </ImageCropperSelection>
      </ImageCropperViewport>
      <div className={imageCropperControlsStyle}>
        <ImageCropperZoom
          aria-label={zoomLabel}
          data-role="image-cropper-zoom"
          className={(state) => imageCropperRecipe({ disabled: state.disabled }).zoom}
        />
        <ImageCropperRotate
          aria-label={rotateLabel}
          data-role="image-cropper-rotate"
          className={imageCropperRecipe().rotate}
        >
          {rotateLabel}
        </ImageCropperRotate>
        <ImageCropperFlip
          aria-label={flipLabel}
          data-role="image-cropper-flip"
          className={imageCropperRecipe().flip}
        >
          {flipLabel}
        </ImageCropperFlip>
      </div>
    </UiImageCropper>
  );
}
