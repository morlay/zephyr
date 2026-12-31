// 悬停卡：指针或键盘焦点停在触发器上一会儿，旁边浮出一张预览卡。
// 停留 / 离开的延迟、焦点规则、Escape 与「卡挂在 top layer」都由 `@ui-sdk/react/hover-card` 绑定
// （触发器换成 `button`，上游默认是 `a`）。
// 视觉是 `HoverCard.css.ts` 的卡片 recipe + 触发按钮常量 —— 重写自上游 `ui-primitives` 的 `HoverCard.module.css`
// （不再 import 上游表）；卡片材质复用 `surface.css.ts` 的 `surfaceRecipe` / `surfaceMaterialStyle`（与菜单族同一份），
// 退场期（`open` 为 false）的淡出走 recipe 的 `open` 变体。

import type { ReactNode } from "react";
import {
  HoverCard as UiHoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@ui-sdk/react/hover-card";
import { classes } from "../classes.ts";
import { hoverCardRecipe, hoverCardTriggerStyle } from "./HoverCard.css.ts";
import { surfaceMaterialStyle, surfaceRecipe } from "./surface.css.ts";

export interface HoverCardProps {
  /** 触发按钮里的内容。 */
  trigger: ReactNode;
  /** 卡片内容。 */
  children: ReactNode;
  /** 触发按钮的无障碍名；省略时用可见文案。 */
  triggerLabel?: string | undefined;
  /** 是否打开（受控）；省略时由指针悬停 / 键盘焦点自动开关。 */
  open?: boolean | undefined;
  /** 请求的开合状态（受控时必给）。 */
  onOpenChange?: ((next: boolean) => void) | undefined;
  /** 指针 / 焦点停多久才出现（毫秒）；缺省 600。 */
  delay?: number | undefined;
  /** 离开后多久收起（毫秒）；缺省 300。 */
  closeDelay?: number | undefined;
  /** 是否禁止弹出（触发器仍可用）。 */
  disabled?: boolean;
  /** 卡片偏好靠哪一侧。 */
  side?: "top" | "right" | "bottom" | "left" | undefined;
  /** 卡片与锚点的对齐档。 */
  align?: "start" | "center" | "end" | undefined;
  /** 摆放用的额外类（落在触发按钮上）。 */
  className?: string | undefined;
}

/**
 * 画一张悬停预览卡（触发按钮 + 浮层卡片）。
 * @param props - 触发内容、卡片内容与延迟。
 * @returns 触发按钮与（弹出时的）卡片。
 */
export function HoverCard({
  trigger,
  children,
  triggerLabel,
  open,
  onOpenChange,
  delay,
  closeDelay,
  disabled = false,
  side,
  align,
  className,
}: HoverCardProps): ReactNode {
  return (
    <UiHoverCard
      disabled={disabled}
      {...(open === undefined ? {} : { open })}
      {...(onOpenChange === undefined
        ? {}
        : {
            onOpenChange: (next: boolean) => {
              onOpenChange(next);
            },
          })}
      {...(delay === undefined ? {} : { delay })}
      {...(closeDelay === undefined ? {} : { closeDelay })}
    >
      <HoverCardTrigger
        data-role="hover-card"
        className={classes(hoverCardTriggerStyle, className)}
        render={<button type="button" />}
        {...(triggerLabel === undefined ? {} : { "aria-label": triggerLabel })}
      >
        {trigger}
      </HoverCardTrigger>
      <HoverCardContent
        data-role="hover-card-content"
        className={(state) => classes(surfaceRecipe(), hoverCardRecipe({ open: state.open }))}
        {...(side === undefined ? {} : { side })}
        {...(align === undefined ? {} : { align })}
      >
        <div aria-hidden="true" className={surfaceMaterialStyle} />
        {children}
      </HoverCardContent>
    </UiHoverCard>
  );
}
