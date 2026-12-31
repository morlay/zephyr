// 列表行控件：一行里的整行按钮（行首状态 / 图形 + 名称 + 行尾时间或箭头）。
// 按钮行为（角色、`aria-disabled`、回车与空格、焦点）由 `@ui-sdk/react/button` 绑定，与 `Button` 同一路；
// props 形状照 `Button` 的口径（`disabled` / `className` / `style` 那套），业务只摆结构、不写样式。
// 视觉两档：`card`（卡片里的列表行）与 `panel`（右栏 / 面板的行按钮）；取值出处见 `ListRowButton.module.css`。

import { forwardRef, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import { Button as UiButton } from "@ui-sdk/react/button";
import { classes } from "../classes.ts";
import {
  listRowButtonCardLabelStyle,
  listRowButtonGlyphStyle,
  listRowButtonLabelStyle,
  listRowButtonMetaStyle,
  listRowButtonPanelGlyphStyle,
  listRowButtonRecipe,
} from "./ListRowButton.css.ts";

/** 行按钮的两档外观。 */
export type ListRowVariant = "card" | "panel";

/** 行按钮的对外 props（与 `Button` 同形，另加 `variant` 与两个槽）。 */
export type ListRowButtonProps = Omit<
  ComponentProps<typeof UiButton>,
  "className" | "style" | "children"
> & {
  /** 外观档：卡片里的列表行（缺省），还是面板里的行按钮。 */
  variant?: ListRowVariant;
  /** 行首的状态图标或面板图形。 */
  icon?: ReactNode;
  /** 行尾的副文案（相对时间这类）或箭头。 */
  meta?: ReactNode;
  className?: string | undefined;
  style?: CSSProperties;
  children?: ReactNode;
};

export const ListRowButton = forwardRef<HTMLButtonElement, ListRowButtonProps>(
  function ListRowButton(
    { variant = "card", icon, meta, className, children, ...rest },
    ref,
  ): ReactNode {
    return (
      <UiButton
        {...rest}
        ref={ref}
        data-role="row-button"
        data-variant={variant}
        className={(state) =>
          classes(
            listRowButtonRecipe({
              variant,
              disabled: state.disabled,
              pending: state.pending,
            }),
            className,
          )
        }
      >
        {icon != null && (
          <span
            className={variant === "panel" ? listRowButtonPanelGlyphStyle : listRowButtonGlyphStyle}
          >
            {icon}
          </span>
        )}
        <span
          className={classes(
            listRowButtonLabelStyle,
            variant === "card" ? listRowButtonCardLabelStyle : undefined,
          )}
        >
          {children}
        </span>
        {meta != null && <span className={listRowButtonMetaStyle}>{meta}</span>}
      </UiButton>
    );
  },
);
