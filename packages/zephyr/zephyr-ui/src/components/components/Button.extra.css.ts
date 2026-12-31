// 本包对上游 Button 的差异（其余视觉全在上游 `Button.module.css`）：recipe，variants 两层——
//   · 设计变体 `tone`（我们的 props：`danger` 把 primary 的填充换成错误色）；
//   · ui-sdk state（`disabled` / `pending`：ui-sdk 在 focusableWhenDisabled 与 pending 下不落原生 disabled，
//     改落 `aria-disabled='true'` + `data-disabled` / `data-pending` —— 禁用视觉由 state 直接进 recipe）。
// 另有 base 的 `whiteSpace: nowrap`（「添加」这类短词不该被折成两行）。
//
// **过渡期例外（应用给上游阶段消除）**：上游 `Button.module.css` 的 `:hover:not(:disabled)` / `:active:not(:disabled)`
// 在「禁用但可聚焦」时仍会命中（没有原生 disabled 可挡）。这里不去跟它的选择器比特异性，而是把上游那几条规则读的
// `--dsw-alias-*` 变量在本元素上重绑回本态（`--dsw-alias-*` 是上游变量名：上游表还在读它们）。
// 应用给上游（把上游视觉搬进 our recipe、不再加载上游表）之后这几行重绑一起删。
import { recipe } from "@vanilla-extract/recipes";
import { vars } from "../../theme/tokens.ts";

/** 禁用但可聚焦（或 pending）时的视觉：禁用光标 + 0.4 透明 + 把上游 hover 档的跳档变量重绑回本态。 */
const disabledState = {
  cursor: "not-allowed",
  opacity: vars.opacity.disabled,
  vars: {
    // 过渡期：上游 Button.module.css 读 --dsw-*；应用给上游阶段消除。
    "--dsw-alias-button-primary-hover": "var(--dsw-alias-button-primary-fill)",
    "--dsw-alias-button-tool-bar-hover": "var(--dsw-alias-button-tool-bar-fill)",
    "--dsw-alias-interactive-bg-hover": "transparent",
    "--dsw-alias-interactive-bg-active": "transparent",
  },
} as const;

/** Button 差异的 recipe：`tone`（设计变体）+ `disabled` / `pending`（ui-sdk state）。 */
export const buttonExtraRecipe = recipe({
  base: { whiteSpace: "nowrap" },
  variants: {
    tone: {
      danger: {
        vars: {
          // 过渡期：上游 Button.module.css 读 --dsw-*；应用给上游阶段消除。错误色用 our semantic（与上游 state-error-primary 同值）。
          "--dsw-alias-button-primary-fill": vars.color.semantic.background.danger.default,
        },
      },
    },
    disabled: { true: disabledState },
    // pending：上游没有 pending 档，不另造视觉 —— 它本来就不可按（ui-sdk 同样落 aria-disabled 宣告），落到同一条禁用视觉。
    pending: { true: disabledState },
  },
});
