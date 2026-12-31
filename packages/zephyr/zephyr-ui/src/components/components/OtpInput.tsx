// 一次性口令：一格一字，整格都可聚焦（真正的输入是一个盖在格子上的透明 input，键盘、粘贴与表单语义都由
// `@ui-sdk/react/otp-input` 绑定）。`value` 由调用方持有。
// 视觉自写（上游 `ui-primitives` 没有同名片）：格子照上游 `Input.module.css` 的 `.wrap`（0.5px 描边、
// radius-md、layer-1 底），空格 / 已填 / 当前格 / 禁用挂在 ui-sdk 落的状态属性（`data-filled` /
// `data-active` / `data-fake-caret` / `data-disabled`）上。

import type { ReactNode } from "react";
import { OTPInput, OTPInputGroup, OTPInputSlot } from "@ui-sdk/react/otp-input";
import { classes } from "../classes.ts";
import { otpInputRecipe } from "./OtpInput.css.ts";

export interface OtpInputProps {
  /** 当前口令；控件完全受控。 */
  value: string;
  /** 请求的下一个口令（打字、粘贴或删除）。 */
  onChange: (next: string) => void;
  /** 输入的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 位数（每格一字）；缺省 6。 */
  length?: number;
  /** 是否拒绝输入。 */
  disabled?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个一次性口令输入。
 * @param props - 当前口令、回调、位数与无障碍名。
 * @returns 口令输入（一格一字的格子行 + 盖在上面的隐藏 input）。
 */
export function OtpInput({
  value,
  onChange,
  label,
  length = 6,
  disabled = false,
  className,
}: OtpInputProps): ReactNode {
  return (
    <OTPInput
      value={value}
      onValueChange={(next) => {
        onChange(next);
      }}
      maxLength={length}
      disabled={disabled}
      aria-label={label}
      data-role="otp-input"
      className={(state) => classes(otpInputRecipe({ disabled: state.disabled }).root, className)}
    >
      <OTPInputGroup className={classes(otpInputRecipe().group)}>
        {Array.from({ length }, (_, index) => (
          <OTPInputSlot
            key={index}
            index={index}
            data-role="otp-input-slot"
            className={(state) =>
              classes(otpInputRecipe({ focused: state.focused, disabled: state.disabled }).slot)
            }
          />
        ))}
      </OTPInputGroup>
    </OTPInput>
  );
}
