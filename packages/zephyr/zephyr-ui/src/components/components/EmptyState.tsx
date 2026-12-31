// 空态：一块居中的「这里没有东西」提示（可带一句说明与一个动作）。
// 行为没有——文案与动作都由调用方给（业务不写样式，空态的居中与间距归 `EmptyState.css.ts`）。

import type { ReactNode } from "react";
import { classes } from "../classes.ts";
import {
  emptyStateActionStyle,
  emptyStateDescriptionStyle,
  emptyStateStyle,
  emptyStateTitleStyle,
} from "./EmptyState.css.ts";

export interface EmptyStateProps {
  /** 主文案（「没有通知」这类）。 */
  title: ReactNode;
  /** 说明（可省）。 */
  description?: ReactNode;
  /** 动作区（可省：一个按钮或一条链接）。 */
  action?: ReactNode;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一块空态。
 * @param props - 主文案、说明、动作与摆放类。
 * @returns 空态元素。
 */
export function EmptyState({ title, description, action, className }: EmptyStateProps): ReactNode {
  return (
    <div data-role="empty-state" className={classes(emptyStateStyle, className)}>
      <span className={emptyStateTitleStyle}>{title}</span>
      {description == null ? null : (
        <span className={emptyStateDescriptionStyle}>{description}</span>
      )}
      {action == null ? null : <span className={emptyStateActionStyle}>{action}</span>}
    </div>
  );
}
