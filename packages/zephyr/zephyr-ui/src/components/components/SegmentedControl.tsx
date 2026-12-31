// 分段控件：几个等宽段里恰好一个开着，用来把卡片或面板在几档之间切换。
// 选择由调用方持有；`label` 必填，所以这个控件不会以「没有无障碍名」的样子出现。
// 选中的状态、方向键与 roving tabindex 都由 `@ui-sdk/react/segmented-control` 绑定；
// 视觉是 `SegmentedControl.css.ts` —— 重写自上游 `ui-primitives` 的 `SegmentedControl.module.css`（不再 import
// 上游表，token 换 our semantic）：指示器不再用上游那条「段数 × 选中下标」的算式，改读 ui-sdk 量完写进元素的
// 像素变量（`--segmented-control-indicator-*`），段吃 `checked` / `disabled` part state。

import type { ReactNode } from "react";
import {
  SegmentedControl as UiSegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { classes } from "../classes.ts";
import {
  segmentControlStyle,
  segmentIndicatorStyle,
  segmentItemRecipe,
} from "./SegmentedControl.css.ts";

/** `SegmentedControl` 的一段。 */
export interface SegmentedControlOption<Value extends string> {
  /** 选中这一段时调用方拿到的值。 */
  value: Value;
  /** 本地化的段名。 */
  label: string;
  /** 这一段是否拒绝选中。 */
  disabled?: boolean;
  /** 本地化的悬停说明，通常是为什么选不了。 */
  title?: string;
}

export interface SegmentedControlProps<Value extends string> {
  /** 调用方给的基 id（旧调用还会传：现在段名与 `aria-controls` 由行为层自己生成，`id` 不再参与）。 */
  id?: string;
  /** 当前选中的值；控件完全受控。 */
  value: Value;
  /** 按显示顺序排的段（至少两段）。 */
  options: readonly SegmentedControlOption<Value>[];
  /** 点击或方向键请求的下一个值（不会是已经选中的那个）。 */
  onChange: (next: Value) => void;
  /** 这一组段的无障碍名。 */
  label: string;
  /** 锁住每一段（典型场景：面板里的写入 / 读取在途，切换会把它孤儿掉）。 */
  disabled?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个分段控件。
 * @param props - 当前值、段清单、回调与无障碍名。
 * @returns 这一组段。
 */
export function SegmentedControl<Value extends string>({
  value,
  options,
  onChange,
  label,
  disabled = false,
  className,
}: SegmentedControlProps<Value>): ReactNode {
  return (
    <UiSegmentedControl
      value={value}
      onValueChange={(next) => {
        if (next !== null && next !== value) onChange(next);
      }}
      disabled={disabled}
      aria-label={label}
      data-role="segmented-control"
      className={classes(segmentControlStyle, className)}
    >
      <SegmentedControlIndicator className={segmentIndicatorStyle} />
      {options.map((option) => (
        <SegmentedControlItem
          key={option.value}
          value={option.value}
          disabled={option.disabled === true}
          title={option.title}
          className={(state) =>
            segmentItemRecipe({ checked: state.checked, disabled: state.disabled })
          }
        >
          {option.label}
        </SegmentedControlItem>
      ))}
    </UiSegmentedControl>
  );
}
