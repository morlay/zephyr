// 数字输入：输入框 + 上 / 下两个步进按钮。
// 步进、按住连发、上下键、输入解析 / 夹到 [min, max] 与隐藏的表单值都由 `@ui-sdk/react/number-input` 绑定；
// `value` 是数字（`null` 表示空），由调用方持有。
// 视觉自写（上游 `ui-primitives` 没有同名片）：外壳与文字照上游 `Input.module.css` 的 `.wrap` / `.input`
// （32px 高、0 8px 内距、0.5px border-l4、radius-md、layer-1 底、14/22 主字色）；步进按钮是 dsh 风格的
// 20×20 方按钮（radius-sm、hover 底、禁用 0.4）。

import type { ReactNode } from "react";
import {
  NumberInput as UiNumberInput,
  NumberInputControl,
  NumberInputDecrement,
  NumberInputGroup,
  NumberInputIncrement,
} from "@ui-sdk/react/number-input";
import { classes } from "../classes.ts";
import { ChevronDown } from "../icons/icons.tsx";
import { numberInputFlipStyle, numberInputRecipe } from "./NumberInput.css.ts";

export interface NumberInputProps {
  /** 当前值；`null` 表示空（控件完全受控）。 */
  value: number | null;
  /** 请求的下一个值（打字、步进、滚轮、拖动都走它）。 */
  onChange: (next: number | null) => void;
  /** 输入框的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 加一档按钮的无障碍名（本地化）。 */
  incrementLabel: string;
  /** 减一档按钮的无障碍名（本地化）。 */
  decrementLabel: string;
  /** 允许的最小值（可省）。 */
  min?: number | undefined;
  /** 允许的最大值（可省）。 */
  max?: number | undefined;
  /** 一档的步长（可省；ui-sdk 默认 1）。 */
  step?: number | undefined;
  /** 是否拒绝输入。 */
  disabled?: boolean;
  /** 只读（看得到、选得了，改不了）。 */
  readOnly?: boolean;
  /** 空时的提示。 */
  placeholder?: string | undefined;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个数字输入。
 * @param props - 当前值、回调、范围与无障碍名。
 * @returns 数字输入元素。
 */
export function NumberInput({
  value,
  onChange,
  label,
  incrementLabel,
  decrementLabel,
  min,
  max,
  step,
  disabled = false,
  readOnly = false,
  placeholder,
  className,
}: NumberInputProps): ReactNode {
  return (
    <UiNumberInput
      value={value}
      onValueChange={(next) => {
        onChange(next);
      }}
      {...(min === undefined ? {} : { min })}
      {...(max === undefined ? {} : { max })}
      {...(step === undefined ? {} : { step })}
      disabled={disabled}
      readOnly={readOnly}
      data-role="number-input"
      className={(state) => classes(numberInputRecipe(state).root, className)}
    >
      <NumberInputGroup className={(state) => classes(numberInputRecipe(state).group)}>
        <NumberInputControl
          className={(state) => classes(numberInputRecipe(state).control)}
          aria-label={label}
          placeholder={placeholder}
        />
        <NumberInputDecrement
          className={(state) => classes(numberInputRecipe(state).decrement)}
          aria-label={decrementLabel}
        >
          <ChevronDown size={14} strokeWidth={1.5} aria-hidden="true" />
        </NumberInputDecrement>
        <NumberInputIncrement
          className={(state) => classes(numberInputRecipe(state).increment)}
          aria-label={incrementLabel}
        >
          <ChevronDown
            size={14}
            strokeWidth={1.5}
            aria-hidden="true"
            className={numberInputFlipStyle}
          />
        </NumberInputIncrement>
      </NumberInputGroup>
    </UiNumberInput>
  );
}
