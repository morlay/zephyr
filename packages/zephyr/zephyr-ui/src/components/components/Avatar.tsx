// 头像：有照片显示照片，没有或加载失败时显示字母。
// 「图片加载到了没有」与回退的显隐由 `@ui-sdk/react/avatar` 绑定（根落 `data-loading-status`，图片没加载
// 完之前它自己用内联样式藏起来），`alt` 与 `fallback` 必填 —— 头像不会以没有名字的样子出现。
// 视觉自写（上游 `ui-primitives` 没有同名件，落在 `Avatar.css.ts` 的 slotsRecipe）：圆形头像（`radius.full` 配
// `corner-shape: round`）、`background.raised` 底与二级字色，尺寸三档 24 / 32 / 40（设计变体 `size`）。

import type { ReactNode } from "react";
import { Avatar as UiAvatar, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import { classes } from "../classes.ts";
import { avatarRecipe } from "./Avatar.css.ts";

/** 头像尺寸档：24 / 32 / 40。 */
export type AvatarSize = "sm" | "md" | "lg";

export interface AvatarProps {
  /** 照片地址；省略时不请求图片，直接显示 `fallback`。 */
  src?: string | undefined;
  /** 照片的替代文本（本地化，由渲染点给）。 */
  alt: string;
  /** 没有照片时显示的字母（通常一两个字）。 */
  fallback: string;
  /** 尺寸档；缺省 `md`（32px）。 */
  size?: AvatarSize;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个头像。
 * @param props - 照片地址、替代文本、回退字母与尺寸档。
 * @returns 头像（圆形，图片或字母）。
 */
export function Avatar({ src, alt, fallback, size = "md", className }: AvatarProps): ReactNode {
  const styles = avatarRecipe({ size });
  return (
    <UiAvatar data-role="avatar" data-size={size} className={classes(styles.root, className)}>
      {src === undefined ? null : (
        <AvatarImage src={src} alt={alt} className={classes(styles.image)} />
      )}
      <AvatarFallback className={classes(styles.fallback)}>{fallback}</AvatarFallback>
    </UiAvatar>
  );
}
