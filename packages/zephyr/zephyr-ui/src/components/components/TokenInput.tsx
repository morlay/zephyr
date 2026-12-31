// 令牌输入：可编辑文本里嵌原子令牌（chip），Backspace 删令牌、粘贴与撤销都由 `@ui-sdk/react/token-input` 绑定；
// 值的形状是 `TokenInputValue`（`(string | Token)[]`），由调用方持有。
// 视觉自写（上游 `ui-primitives` 没有同名片）：外壳照上游 `Input.module.css` 的 `.wrap`（0.5px 描边、
// radius-md、layer-1 底），令牌 chip 照本包 `Toggle.extra.module.css` 的按下档（ghost-active 底 + 内描边）。

import type { ReactNode } from "react";
import {
  TokenInput as UiTokenInput,
  TokenInputEditor,
  TokenInputToken,
  TokenInputTokenRemove,
  type TokenInputValue,
} from "@ui-sdk/react/token-input";
import { classes } from "../classes.ts";
import { IconCloseOutlineRegular } from "../icons/icons.tsx";
import { tokenInputLabelStyle, tokenInputRecipe } from "./TokenInput.css.ts";

export interface TokenInputProps {
  /** 当前值（文本与令牌按顺序混排）；控件完全受控。 */
  value: TokenInputValue;
  /** 请求的下一个值（打字、粘贴、删令牌、撤销）。 */
  onChange: (next: TokenInputValue) => void;
  /** 编辑区的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 空时的提示（画在编辑区的 `aria-placeholder` 上）。 */
  placeholder?: string | undefined;
  /** 是否拒绝输入。 */
  disabled?: boolean;
  /** 只读（看得到、选得了，改不了）。 */
  readOnly?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一个令牌输入。
 * @param props - 当前值、回调、提示与无障碍名。
 * @returns 令牌输入（可编辑文本 + 令牌 chip）。
 */
export function TokenInput({
  value,
  onChange,
  label,
  placeholder,
  disabled = false,
  readOnly = false,
  className,
}: TokenInputProps): ReactNode {
  return (
    <UiTokenInput
      value={value}
      onValueChange={(next) => {
        onChange(next);
      }}
      disabled={disabled}
      readOnly={readOnly}
      renderToken={(token) => (
        <TokenInputToken
          className={(state) => classes(tokenInputRecipe(state).token)}
          data-role="token-input-token"
        >
          <span className={tokenInputLabelStyle}>{token.label}</span>
          <TokenInputTokenRemove
            className={classes(tokenInputRecipe()["token-remove"])}
            data-role="token-input-token-remove"
          >
            <IconCloseOutlineRegular size={12} />
          </TokenInputTokenRemove>
        </TokenInputToken>
      )}
    >
      <TokenInputEditor
        aria-label={label}
        {...(placeholder === undefined ? {} : { placeholder })}
        data-role="token-input"
        className={(state) => classes(tokenInputRecipe(state).editor, className)}
      />
    </UiTokenInput>
  );
}
