// 勾选框：受控的 checked / indeterminate，`label` 必填（既是可见文本也是无障碍名——渲染点不能把它画成没有
// 名字的样子）。`hideLabel` 时可见文本换成视觉隐藏（`VisuallyHidden`）：`label` 仍是无障碍名，视觉上只露
// 方框——列表行里的行选择用它（行里不该再出现一遍标题）。状态、点击与表单语义由 `@ui-sdk/react/checkbox` 绑定
// （根是 `button role=checkbox`，里面一个隐藏的原生 input 参与表单）。
// 视觉是 `Checkbox.css.ts` 的两个 recipe —— 重写自上游 `ui-primitives` 的 `Checkbox.module.css`（不再 import
// 上游表，token 换 our semantic）；方框画在指示器（`data-slot="checkbox-indicator"`）上，`checked` /
// `indeterminate` / `disabled` 直接吃 ui-sdk `checkbox` 的 part state。

import type { ReactNode } from "react";
import { Checkbox as UiCheckbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { classes } from "../classes.ts";
import { Check } from "lucide-react";
import { VisuallyHidden } from "./VisuallyHidden.tsx";
import { checkboxIndicatorRecipe, checkboxRecipe } from "./Checkbox.css.ts";

export interface CheckboxProps {
  /** 当前状态；控件完全受控。 */
  checked: boolean;
  /** 点击请求的下一个状态（不确定态被按下变成勾选）。 */
  onChange: (next: boolean) => void;
  /** 可见文本 + 无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 是否拒绝输入。 */
  disabled?: boolean;
  /** 第三种状态：组内选项只勾了一部分（读屏念作 mixed，按下变勾选）。 */
  indeterminate?: boolean;
  /** 悬停说明。 */
  title?: string | undefined;
  /** 只露方框：`label` 仍必填（无障碍名），可见文本换成视觉隐藏（列表行里的行选择用）。 */
  hideLabel?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个勾选框。
 * @param props - 状态、回调与可见文案。
 * @returns 勾选框元素（根是 `role=checkbox` 的按钮）。
 */
export function Checkbox({
  checked,
  onChange,
  label,
  disabled = false,
  indeterminate = false,
  title,
  hideLabel = false,
  className,
}: CheckboxProps): ReactNode {
  return (
    <UiCheckbox
      checked={indeterminate ? "indeterminate" : checked}
      onCheckedChange={(next) => {
        onChange(next === true);
      }}
      disabled={disabled}
      title={title}
      data-role="checkbox"
      aria-label={label}
      className={(state) => classes(checkboxRecipe({ disabled: state.disabled }), className)}
    >
      <CheckboxIndicator
        keepMounted
        className={(state) =>
          checkboxIndicatorRecipe({ checked: state.checked, indeterminate: state.indeterminate })
        }
        aria-hidden="true"
      >
        <Check size={12} strokeWidth={1.5} aria-hidden="true" />
      </CheckboxIndicator>
      {hideLabel ? <VisuallyHidden>{label}</VisuallyHidden> : label}
    </UiCheckbox>
  );
}
