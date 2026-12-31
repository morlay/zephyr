// 无障碍隐藏文本：给屏幕阅读器的一句话，视觉上不占位（图标按钮旁边的状态说明就用它）。
// 视觉在 `VisuallyHidden.css.ts`（静态常量，没有状态）。

import type { HTMLAttributes, ReactNode } from "react";
import { visuallyHiddenStyle } from "./VisuallyHidden.css.ts";

export interface VisuallyHiddenProps extends HTMLAttributes<HTMLSpanElement> {
  children: ReactNode;
}

export function VisuallyHidden({ children, ...rest }: VisuallyHiddenProps): ReactNode {
  return (
    <span className={visuallyHiddenStyle} {...rest}>
      {children}
    </span>
  );
}
