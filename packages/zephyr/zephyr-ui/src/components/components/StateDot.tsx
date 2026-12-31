// 状态点：10px 槽位里画一个实心圆，颜色说状态（`warning` 是要人注意的琥珀 —— 侧栏「待回答」
// 与通知未读点用的就是这一档）。槽位与 20% 内缩的圆照上游 `ui-primitives` 的 `StateDot.module.css`，
// 四档语义色换 our semantic（`StateDot.css.ts` 的 `style()` 常量 + `[data-state]` 选择器）。
// 非交互，`aria-hidden`（配文字用）。

import type { ReactNode } from "react";
import { classes } from "../classes.ts";
import { stateDotStyle } from "./StateDot.css.ts";

/** 状态点的语义档：完成 / 要人注意 / 失败 / 空闲。 */
export type StateDotState = "done" | "warning" | "error" | "idle";

export interface StateDotProps {
  /** 哪一档语义色；缺省 `warning`（要人注意）。 */
  state?: StateDotState;
  /** 外框边长（CSS px）；缺省 10（圆点直径 = 20% 内缩后的 6px）。 */
  size?: number;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个状态点。
 * @param props - 语义档、边长与摆放类。
 * @returns 状态点元素。
 */
export function StateDot({ state = "warning", size = 10, className }: StateDotProps): ReactNode {
  return (
    <span
      data-role="state-dot"
      data-state={state}
      className={classes(stateDotStyle, className)}
      style={{ width: size, height: size }}
      aria-hidden="true"
    />
  );
}
