// 滚动区：自带滚动条的容器（滚动、拖动滑块、键盘与「当前滚到哪」都由 `@ui-sdk/react/scroll-area` 绑定；
// 视口内联写 `overflow: auto`，滚动条与滑块的位置 / 尺寸也由 ui-sdk 内联给）。
// 视觉自写（上游 `ui-primitives` 没有同名件）：8px 滚动条轨道照本包 `Slider` / `Progress` 的轨道档
// （`999px` 配 `corner-shape: round`），滑块用主题的滚动条 token（`--dsw-alias-scrollbar-bg-l2` /
// `--dsw-alias-scrollbar-hover-l2`，与 `Select` 的滚动条同值）。

import type { ReactNode } from "react";
import {
  ScrollArea as UiScrollArea,
  ScrollAreaContent,
  ScrollAreaCorner,
  ScrollAreaScrollbar,
  ScrollAreaThumb,
  ScrollAreaViewport,
} from "@ui-sdk/react/scroll-area";
import { classes } from "../classes.ts";
import { scrollAreaRecipe } from "./ScrollArea.css.ts";

/** 滚动条什么时候露面。 */
export type ScrollAreaType = "auto" | "always" | "scroll" | "hover";

export interface ScrollAreaProps {
  /** 滚动区里的内容。 */
  children?: ReactNode;
  /** 滚动视口的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 滚动条什么时候可见；缺省悬停 / 滚动时。 */
  type?: ScrollAreaType | undefined;
  /** 视口的高度上限（CSS px）；缺省 240。 */
  maxHeight?: number | undefined;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个自带滚动条的滚动区。
 * @param props - 内容、无障碍名、滚动条时机与高度上限。
 * @returns 滚动区（视口 + 竖 / 横两条滚动条）。
 */
export function ScrollArea({
  children,
  label,
  type = "hover",
  maxHeight = 240,
  className,
}: ScrollAreaProps): ReactNode {
  const styles = scrollAreaRecipe();
  return (
    <UiScrollArea
      type={type}
      data-role="scroll-area"
      className={classes(styles.root, className)}
      style={{ maxHeight }}
    >
      <ScrollAreaViewport aria-label={label} className={classes(styles.viewport)}>
        <ScrollAreaContent className={classes(styles.content)}>{children}</ScrollAreaContent>
      </ScrollAreaViewport>
      <ScrollAreaScrollbar
        orientation="vertical"
        className={(state) =>
          classes(scrollAreaRecipe({ orientation: state.orientation }).scrollbar)
        }
      >
        <ScrollAreaThumb
          className={(state) => classes(scrollAreaRecipe({ dragging: state.dragging }).thumb)}
        />
      </ScrollAreaScrollbar>
      <ScrollAreaScrollbar
        orientation="horizontal"
        className={(state) =>
          classes(scrollAreaRecipe({ orientation: state.orientation }).scrollbar)
        }
      >
        <ScrollAreaThumb
          className={(state) => classes(scrollAreaRecipe({ dragging: state.dragging }).thumb)}
        />
      </ScrollAreaScrollbar>
      <ScrollAreaCorner className={classes(styles.corner)} />
    </UiScrollArea>
  );
}
