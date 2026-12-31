// 可选中胶囊组：一组共享同一份值的胶囊，组里只有一个 tab 停点、方向键在组内走位。
// 按下状态与走位由 `@ui-sdk/react/toggle` 绑定（根是 `role=group` 的 div，组内每项仍是 `role=button`
// 且按下走 `data-pressed`）；胶囊的视觉复用同批 `pill.css.ts` 的 recipe（与独立 `Toggle` 同一份），本文件只写
// 组的排版（`ToggleGroup.css.ts` 的 `toggleGroupRecipe`，吃 ui-sdk `toggle-group` 的 state `orientation`）。
// `data-role`：组根是 `toggle-group`，组内项沿用 `toggle`（与独立胶囊同一个身份位，视觉也是同一套）。

import type { ReactNode } from "react";
import { Toggle as UiToggle, ToggleGroup as UiToggleGroup } from "@ui-sdk/react/toggle";
import { classes } from "../classes.ts";
import { pillRecipe } from "./pill.css.ts";
import { toggleGroupRecipe } from "./ToggleGroup.css.ts";

/** 组里的一颗胶囊。 */
export interface ToggleGroupOption {
  /** 按下这一颗时调用方拿到的值。 */
  value: string;
  /** 可见文本 + 无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 这一颗是否拒绝按下。 */
  disabled?: boolean | undefined;
}

export interface ToggleGroupProps {
  /** 按显示顺序排的胶囊。 */
  options: readonly ToggleGroupOption[];
  /** 当前按下的值；控件完全受控。 */
  value: readonly string[];
  /** 请求的下一个值集合（按文档顺序）。 */
  onChange: (next: readonly string[]) => void;
  /** 组的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 是否允许同时按下几颗（缺省一次只按一颗）。 */
  multiple?: boolean;
  /** 是否拒绝整组的输入。 */
  disabled?: boolean;
  /** 排列方向；缺省横排。 */
  orientation?: "horizontal" | "vertical";
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一组可选中胶囊。
 * @param props - 选项、当前值、回调、无障碍名与方向。
 * @returns 胶囊组（组内每颗胶囊带 `data-role="toggle"`）。
 */
export function ToggleGroup({
  options,
  value,
  onChange,
  label,
  multiple = false,
  disabled = false,
  orientation = "horizontal",
  className,
}: ToggleGroupProps): ReactNode {
  return (
    <UiToggleGroup
      value={[...value]}
      onValueChange={(next) => {
        onChange(next);
      }}
      multiple={multiple}
      disabled={disabled}
      orientation={orientation}
      aria-label={label}
      data-role="toggle-group"
      className={(state) =>
        classes(toggleGroupRecipe({ orientation: state.orientation }), className)
      }
    >
      {options.map((option) => (
        <UiToggle
          key={option.value}
          value={option.value}
          disabled={option.disabled === true}
          data-role="toggle"
          className={(state) =>
            classes(pillRecipe({ pressed: state.pressed, disabled: state.disabled }))
          }
        >
          {option.label}
        </UiToggle>
      ))}
    </UiToggleGroup>
  );
}
