// 气泡提示：挂在单个锚点元素上（悬停或键盘聚焦时出现）。
// 悬停 / 聚焦 / 延迟 / 定位 / 收起都由 `@ui-sdk/react/tooltip` 绑定；
// 视觉是 `Tooltip.css.ts` 的 recipe —— 重写自上游 `ui-primitives` 的 `Tooltip.module.css`（不再 import 上游表，
// token 换 our semantic）；ui-sdk 写的 left/top 已经是气泡左上角的最终坐标，所以不抄上游那套 `[data-side]` 的
// transform 位移。`instant` part state 跳过入场动画（刚关过另一个气泡）。

import { Children, type ReactElement, type ReactNode } from "react";
import { Tooltip as UiTooltip, TooltipContent, TooltipTrigger } from "@ui-sdk/react/tooltip";
import { classes } from "../classes.ts";
import { tooltipRecipe } from "./Tooltip.css.ts";

/** 气泡相对锚点的方向。 */
export type TooltipSide = "top" | "right" | "bottom" | "left";

export interface TooltipProps {
  /** 气泡文案（本地化，由渲染点给）。 */
  label: ReactNode;
  /** 优先放在锚点的哪一侧；缺省 `right`。 */
  side?: TooltipSide;
  /** 先别弹（锚点照常渲染，不重挂它）。 */
  disabled?: boolean;
  /** 气泡本身的额外类。 */
  className?: string | undefined;
  /** 单个锚点元素（它自己的 ref 与事件照常生效）。 */
  children: ReactElement;
}

/**
 * 给一个锚点挂个气泡提示。
 * @param props - 文案、方向与被挂的那个元素。
 * @returns 锚点与它的气泡（气泡在打开时渲染到 body）。
 */
export function Tooltip({
  label,
  side = "right",
  disabled = false,
  className,
  children,
}: TooltipProps): ReactNode {
  // 锚点必须是单个元素：气泡的 props 只能整份交给它。
  const anchor = Children.only(children);
  return (
    <UiTooltip delay={0} disabled={disabled}>
      <TooltipTrigger render={anchor} />
      <TooltipContent
        side={side}
        data-role="tooltip"
        className={(state) => classes(tooltipRecipe({ instant: state.instant }), className)}
      >
        {label}
      </TooltipContent>
    </UiTooltip>
  );
}
