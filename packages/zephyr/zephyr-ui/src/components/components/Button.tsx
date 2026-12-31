// 按钮：行为、可访问性与按下意图都由 `@ui-sdk/react/button` 自动绑定（`usePrimitive` / `usePart`），
// 视觉直接吃上游 `ui-primitives` 的 `Button.module.css`（上游表仍读 `--dsw-*` token），
// 本包的差异（文字不换行、`tone="danger"`、禁用 / pending 视觉）是 `Button.extra.css.ts` 的 recipe：
// 设计变体 `tone` 来自我们的 props，`disabled` / `pending` 直接吃 ui-sdk 的 part state（`className` 传函数）。

import { forwardRef, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import uiCss from "@deepseek-ai/dsh-client-ui-primitives/src/client/Button.module.css";
import { Button as UiButton } from "@ui-sdk/react/button";
import { classes } from "../classes.ts";
import { buttonExtraRecipe } from "./Button.extra.css.ts";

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
      className={(state) =>
        classes(
          uiCss.button,
          uiCss[variant],
          uiCss[size],
          buttonExtraRecipe({ tone, disabled: state.disabled, pending: state.pending }),
          className,
        )
      }
    >
      {icon != null && <span className={uiCss.icon}>{icon}</span>}
      {children}
    </UiButton>
  );
});
