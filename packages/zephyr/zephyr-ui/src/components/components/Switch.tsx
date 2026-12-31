// 开关：两态切换。`label` 必填、没有缺省——渲染点不能把控件画成没有无障碍名的样子。
// 状态、点击与键盘都由 `@ui-sdk/react/switch` 绑定（受控：`checked` 由调用方持有）；
// 视觉是 `Switch.css.ts` 的两个 recipe（轨道 / 滑块）—— 重写自上游 `ui-primitives` 的 `Switch.module.css`
// （不再 import 上游表）；`checked` / `disabled` 直接吃 ui-sdk 的 part state。

import type { ReactNode } from "react";
import { Switch as UiSwitch, SwitchThumb } from "@ui-sdk/react/switch";
import { classes } from "../classes.ts";
import { switchRecipe, switchThumbRecipe } from "./Switch.css.ts";

export interface SwitchProps {
  /** 当前状态；控件完全受控。 */
  checked: boolean;
  /** 点击请求的下一个状态。 */
  onChange: (next: boolean) => void;
  /** 无障碍名（本地化文案，由渲染点给）。 */
  label: string;
  /** 是否拒绝输入；写入在途时调用方也要置上，不只在部署锁死时。 */
  disabled?: boolean;
  /** 悬停说明，通常是为什么锁死了。 */
  title?: string | undefined;
  /** 摆放用的额外类。 */
  className?: string | undefined;
  /** 挂载时若可用就拿下焦点。 */
  autoFocus?: boolean;
  /** 描述这个控件的那段文字的元素 id。 */
  describedBy?: string | undefined;
}

/**
 * 画一个开关。
 * @param props - 状态、回调与无障碍名。
 * @returns 开关元素。
 */
export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
  title,
  className,
  autoFocus,
  describedBy,
}: SwitchProps): ReactNode {
  return (
    <UiSwitch
      checked={checked}
      onCheckedChange={(next: boolean) => {
        onChange(next);
      }}
      data-role="switch"
      aria-label={label}
      aria-describedby={describedBy}
      title={title}
      disabled={disabled}
      autoFocus={autoFocus}
      className={(state) =>
        classes(switchRecipe({ checked: state.checked, disabled: state.disabled }), className)
      }
    >
      <SwitchThumb className={(state) => switchThumbRecipe({ checked: state.checked })} />
    </UiSwitch>
  );
}
