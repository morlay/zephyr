// 单选组：一组选项里恰好一个选中（行首圆点 + 选项名 + 可选的灰色描述）。
// 选中、点击、方向键与 roving tabindex 由 `@ui-sdk/react/radio` 绑定（组是 `role=radiogroup`，项是
// `role=radio`，各带一个隐藏的原生 radio 参与表单）；本文件只定义样式与对外 props（`label` 必填，
// 控件不会以没有无障碍名的样子出现）。
// 视觉自写（上游 `ui-primitives` 没有同名件）：选项行照同包 `ChoiceGroup.module.css`（40px 起高、
// 8 12 8 8 内距、radius-md、hover 底、选中描边 l2），行首把序号方块换成本包的单选圆点。

import type { ReactNode } from "react";
import { Radio, RadioGroup as UiRadioGroup, RadioIndicator } from "@ui-sdk/react/radio";
import { classes } from "../classes.ts";
import css from "./RadioGroup.module.css";

/** `RadioGroup` 的一个选项。 */
export interface RadioGroupOption {
  /** 选中这一项时调用方拿到的值。 */
  value: string;
  /** 本地化的选项名。 */
  label: string;
  /** 选项的补充说明（可省；灰色小字）。 */
  description?: string | undefined;
  /** 这一项是否拒绝选中。 */
  disabled?: boolean | undefined;
}

export interface RadioGroupProps {
  /** 当前选中的值；控件完全受控。 */
  value: string;
  /** 点击或方向键请求的下一个值（不会等于当前值）。 */
  onChange: (next: string) => void;
  /** 按显示顺序排的选项。 */
  options: readonly RadioGroupOption[];
  /** 这一组的无障碍名。 */
  label: string;
  /** 锁住整个组（每项都不可选，但仍留在 tab 序里）。 */
  disabled?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个单选组。
 * @param props - 当前值、选项清单、回调与无障碍名。
 * @returns 这一组选项。
 */
export function RadioGroup({
  value,
  onChange,
  options,
  label,
  disabled = false,
  className,
}: RadioGroupProps): ReactNode {
  return (
    <UiRadioGroup
      value={value}
      onValueChange={(next) => {
        if (next !== null && next !== value) onChange(next);
      }}
      disabled={disabled}
      aria-label={label}
      data-role="radio-group"
      className={classes(css.group, className)}
    >
      {options.map((option) => (
        <Radio
          key={option.value}
          value={option.value}
          disabled={option.disabled === true}
          data-role="radio"
          data-value={option.value}
          className={classes(css.choice)}
        >
          <RadioIndicator keepMounted className={classes(css.indicator)} aria-hidden="true" />
          <span className={css.copy}>
            <span className={css.label}>{option.label}</span>
            {option.description === undefined || option.description.trim() === "" ? null : (
              <span className={css.description}>{option.description}</span>
            )}
          </span>
        </Radio>
      ))}
    </UiRadioGroup>
  );
}
