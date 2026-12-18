// 图标按钮：坐进对话动作行的那一个（几何与色阶照上游 ui-chat 的 `.action`，见同名 `.module.css`）。
// 按钮行为由 `@ui-sdk/react/button` 自动绑定，本文件只定义样式与无障碍名。

import { forwardRef, type ComponentProps, type ReactNode } from "react";
import { Button as UiButton } from "@ui-sdk/react/button";
import { classes } from "../classes.ts";
import css from "./IconButton.module.css";

export interface IconButtonProps extends Omit<
  ComponentProps<typeof UiButton>,
  "children" | "aria-label" | "className"
> {
  // 无障碍名（图标没有文字，这个名字是它唯一的标识）。
  label: string;
  // 图标。
  children: ReactNode;
  className?: string;
}

// 转出 ref 是必须的：`Tooltip` 靠 cloneElement 挂 ref 找锚点，函数组件吞掉它的话气泡永远不出现。
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, children, type = "button", className, ...rest },
  ref,
): ReactNode {
  return (
    <UiButton
      ref={ref}
      type={type}
      data-role="icon-button"
      aria-label={label}
      className={classes(css.iconButton, className)}
      {...rest}
    >
      {children}
    </UiButton>
  );
});
