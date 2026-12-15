// 按钮：行为、可访问性与按下意图都由 `@ui-sdk/react/button` 自动绑定（`usePrimitive` / `usePart`），
// 本文件只定义视觉档位与样式（`./Button.module.css`）。

import { forwardRef, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import { Button as UiButton } from "@ui-sdk/react/button";
import { classes } from "../classes.ts";
import css from "./Button.module.css";

/** 视觉档位，各自对应一条 `--dsw-alias-button-*` token 家族。 */
export type ButtonVariant = "primary" | "ghost" | "outline" | "toolbar";

/** 尺寸档。 */
export type ButtonSize = "md" | "sm";

/** 配色档：缺省用官方那套；`danger` 换成错误色。 */
export type ButtonTone = "danger";

/** 按钮的对外 props（与上游 `ui-primitives` 的 Button 同形，另加本包的 `tone`）。 */
export type ButtonProps = Omit<
  ComponentProps<typeof UiButton>,
  "className" | "style" | "children"
> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
  tone?: ButtonTone;
  className?: string | undefined;
  style?: CSSProperties;
  children?: ReactNode;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "ghost", size = "md", icon, tone, className, children, ...rest },
  ref,
): ReactNode {
  return (
    <UiButton
      {...rest}
      ref={ref}
      data-role="button"
      className={classes(
        css.button,
        css[variant],
        css[size],
        css.label,
        tone === "danger" ? css.danger : undefined,
        className,
      )}
    >
      {icon != null && <span className={css.icon}>{icon}</span>}
      {children}
    </UiButton>
  );
});
