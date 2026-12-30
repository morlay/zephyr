// 分隔线：两组内容之间的一条线（`role=separator`，`decorative` 时读屏跳过：`role=none`）。
// `aria-orientation` / `data-orientation` 与上述 role 由 `@ui-sdk/react/separator` 给；
// 视觉自写（上游 `ui-primitives` 没有同名件）：dsh 的线是 0.5px 的 `--dsw-alias-border-l2`
// （设置表单的行间分隔与搜索框底边都用它）。样式在 `Separator.css.ts`（vanilla-extract：变量走主题契约）。

import type { ReactNode } from "react";
import { Separator as UiSeparator } from "@ui-sdk/react/separator";
import { classes } from "../classes.ts";
import { horizontal, separator, vertical } from "./Separator.css.ts";

export interface SeparatorProps {
  /** 水平（默认，占满宽）还是竖直（占满高）的线。 */
  orientation?: "horizontal" | "vertical";
  /** 纯装饰（读屏跳过这条线）；分组之间真正有语义的线别置它。 */
  decorative?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一条分隔线。
 * @param props - 朝向与是否纯装饰。
 * @returns 分隔线元素。
 */
export function Separator({
  orientation = "horizontal",
  decorative = false,
  className,
}: SeparatorProps): ReactNode {
  return (
    <UiSeparator
      orientation={orientation}
      decorative={decorative}
      data-role="separator"
      className={classes(separator, orientation === "vertical" ? vertical : horizontal, className)}
    />
  );
}
