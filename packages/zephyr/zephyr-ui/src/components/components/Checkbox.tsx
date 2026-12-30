// 勾选框：受控的 checked / indeterminate，`label` 必填（既是可见文本也是无障碍名——渲染点不能把它画成没有
// 名字的样子）。状态、点击与表单语义由 `@ui-sdk/react/checkbox` 绑定（根是 `button role=checkbox`，里面一个
// 隐藏的原生 input 参与表单）。
// 视觉直接吃上游 `ui-primitives` 的 `Checkbox.module.css`（行布局 / 字色 / 勾与横线的配色），差异只在
// `Checkbox.extra.module.css`：ui-sdk 的勾选框没有可见的原生 input，方框画在指示器
// （`data-slot="checkbox-indicator"`）上，状态读它的 `data-checked` / `data-indeterminate`，焦点与禁用落在根上。
// 上游选择器 → ui-sdk 落点见 `style-map.ts`。

import type { ReactNode } from "react";
import uiCss from "@deepseek-ai/dsh-client-ui-primitives/src/client/Checkbox.module.css";
import { Checkbox as UiCheckbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { classes } from "../classes.ts";
import { IconCheckOutlineRegular } from "../icons/icons.tsx";
import extraCss from "./Checkbox.extra.module.css";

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
      className={classes(uiCss.checkbox, extraCss.checkbox, className)}
    >
      <CheckboxIndicator keepMounted className={classes(extraCss.indicator)} aria-hidden="true">
        <IconCheckOutlineRegular size={12} />
      </CheckboxIndicator>
      {label}
    </UiCheckbox>
  );
}
