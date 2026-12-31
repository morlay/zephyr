// 密码输入：输入框 + 尾部「显示 / 隐藏密码」按钮。
// 显隐切换、输入框的 `type` 跟随、提交表单前自动藏回、CapsLock 状态与表单语义都由
// `@ui-sdk/react/password-input` 绑定；`value` 由调用方持有。
// 视觉自写（上游 `ui-primitives` 没有同名片）：外壳照上游 `Input.module.css` 的 `.wrap`（32px 高、
// 0.5px border-l4、radius-md、layer-1 底），尾部按钮照 `SearchField.module.css` 的 `.clear`（24×24、
// radius-sm、hover 底、focus-visible 环内缩 2px）。

import { useState, type ReactNode } from "react";
import {
  PasswordInput as UiPasswordInput,
  PasswordInputControl,
  PasswordInputToggle,
} from "@ui-sdk/react/password-input";
import { classes } from "../classes.ts";
import { Eye, EyeOff } from "../icons/icons.tsx";
import { passwordInputRecipe } from "./PasswordInput.css.ts";

export interface PasswordInputProps {
  /** 当前值；控件完全受控。 */
  value: string;
  /** 打字请求的新值。 */
  onChange: (next: string) => void;
  /** 输入框的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 切换按钮在「密码藏着」时的无障碍名（本地化）。 */
  showLabel: string;
  /** 切换按钮在「密码明文」时的无障碍名（本地化）。 */
  hideLabel: string;
  /** 空时的提示。 */
  placeholder?: string | undefined;
  /** 浏览器的自动填充档（可省；ui-sdk 默认 `current-password`）。 */
  autoComplete?: string | undefined;
  /** 是否拒绝输入。 */
  disabled?: boolean;
  /** 只读。 */
  readOnly?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个密码输入。
 * @param props - 当前值、回调、显隐文案与无障碍名。
 * @returns 密码输入元素。
 */
export function PasswordInput({
  value,
  onChange,
  label,
  showLabel,
  hideLabel,
  placeholder,
  autoComplete,
  disabled = false,
  readOnly = false,
  className,
}: PasswordInputProps): ReactNode {
  // ui-sdk 自己也有非受控的 visible；这里用受控一份，只为让图标与无障碍名跟着当前显隐换。
  const [visible, setVisible] = useState(false);
  return (
    <UiPasswordInput
      value={value}
      onValueChange={(next) => {
        onChange(next);
      }}
      visible={visible}
      onVisibleChange={(next) => {
        setVisible(next);
      }}
      {...(autoComplete === undefined ? {} : { autoComplete })}
      disabled={disabled}
      readOnly={readOnly}
      data-role="password-input"
      className={(state) => classes(passwordInputRecipe(state).root, className)}
    >
      <PasswordInputControl
        className={(state) => classes(passwordInputRecipe(state).control)}
        aria-label={label}
        placeholder={placeholder}
      />
      <PasswordInputToggle
        className={(state) => classes(passwordInputRecipe(state).toggle)}
        aria-label={visible ? hideLabel : showLabel}
      >
        {visible ? (
          <EyeOff size={16} strokeWidth={1.5} aria-hidden="true" />
        ) : (
          <Eye size={16} strokeWidth={1.5} aria-hidden="true" />
        )}
      </PasswordInputToggle>
    </UiPasswordInput>
  );
}
