// 工具栏：一排可走位的控件（一个 tab 停点，方向键在控件间移动）。
// 走位与禁用由 `@ui-sdk/react/toolbar` 绑定（根是 `role=toolbar`，按钮落 `aria-disabled` + `data-disabled`）。
// 视觉自写（上游 `ui-primitives` 没有同名件）：按钮照上游 `Button.module.css` 的 `.sm` 档（28px 高、
// `--dsw-radius-sm`、12/18、hover 底），分隔线照本包 `Separator` 的 0.5px `--dsw-alias-border-l2`，
// 外框照本包 `Input.module.css` 的容器档（0.5px 描边、`--dsw-radius-md`、`--dsw-alias-bg-layer-1` 底）。

import type { ReactNode } from "react";
import { Toolbar as UiToolbar, ToolbarButton, ToolbarSeparator } from "@ui-sdk/react/toolbar";
import { classes } from "../classes.ts";
import { toolbarRecipe } from "./Toolbar.css.ts";

/** 工具栏里的一件控件：按钮或分隔线。 */
export type ToolbarItem =
  | {
      readonly kind: "button";
      readonly value: string;
      readonly label: string;
      readonly disabled?: boolean | undefined;
    }
  | { readonly kind: "separator"; readonly value: string };

export interface ToolbarProps {
  /** 工具栏的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 按显示顺序排的控件。 */
  items: readonly ToolbarItem[];
  /** 横排 / 竖排；缺省横排。 */
  orientation?: "horizontal" | "vertical";
  /** 是否拒绝整条工具栏的输入。 */
  disabled?: boolean;
  /** 某个按钮被按下。 */
  onAction?: (value: string) => void;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一条工具栏。
 * @param props - 无障碍名、控件清单、方向与回调。
 * @returns 工具栏（按钮与分隔线）。
 */
export function Toolbar({
  label,
  items,
  orientation = "horizontal",
  disabled = false,
  onAction,
  className,
}: ToolbarProps): ReactNode {
  return (
    <UiToolbar
      aria-label={label}
      orientation={orientation}
      disabled={disabled}
      data-role="toolbar"
      className={(state) =>
        classes(toolbarRecipe({ orientation: state.orientation }).root, className)
      }
    >
      {items.map((item) =>
        item.kind === "separator" ? (
          <ToolbarSeparator
            key={item.value}
            className={(state) =>
              classes(toolbarRecipe({ orientation: state.orientation }).separator)
            }
          />
        ) : (
          <ToolbarButton
            key={item.value}
            disabled={item.disabled === true}
            data-role="toolbar-button"
            data-value={item.value}
            className={(state) =>
              classes(
                toolbarRecipe({ disabled: state.disabled, orientation: state.orientation }).button,
              )
            }
            onClick={() => {
              if (disabled || item.disabled === true) return;
              onAction?.(item.value);
            }}
          >
            {item.label}
          </ToolbarButton>
        ),
      )}
    </UiToolbar>
  );
}
