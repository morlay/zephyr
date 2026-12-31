// 按钮：视觉重写自上游 `ui-primitives` 的 `Button.module.css`（不再 import 上游表，token 换 our semantic）。
// 一个 recipe，variants 两层：
//   · 设计变体：`variant`（primary / ghost / outline / toolbar）、`size`（md / sm）、`tone`（danger 把 primary 的填色换成错误色）；
//   · ui-sdk state：`disabled` / `pending`（ui-sdk 在 `focusableWhenDisabled` 与 pending 下不落原生 `disabled`，
//     改落 `aria-disabled='true'` + `data-disabled` / `data-pending`）。
// 悬停 / 按下走 `selectors`（`@media (hover: hover)` 里给），挡板用 `:not(:disabled):not([aria-disabled='true'])`
// 挡掉「禁用但可聚焦」——上游表里那 5 条 `--dsw-*` 重绑的过渡期例外随之删除。
import { style } from "@vanilla-extract/css";
import { recipe } from "@vanilla-extract/recipes";
import { vars } from "../../theme/tokens.ts";

/** 图标槽（16px 方盒，行内居中）。 */
export const buttonIconStyle = style({
  display: "inline-flex",
  width: "16px",
  height: "16px",
  alignItems: "center",
  justifyContent: "center",
});

/** 禁用 / pending 的同一档视觉（禁用光标 + 0.4 透明）；hover / active 已被选择器挡掉，不需要重绑 token。 */
const inactiveState = {
  cursor: "not-allowed",
  opacity: vars.opacity.disabled,
} as const;

/** 悬停 / 按下的挡板：禁用（含 focusableWhenDisabled 的 `aria-disabled`）时该伪类仍会命中，这里挡住。 */
const liveGate = ":not(:disabled):not([aria-disabled='true'])";

/** 按钮 recipe：设计变体 `variant` / `size` / `tone` + ui-sdk state `disabled` / `pending`。 */
export const buttonRecipe = recipe({
  base: {
    boxSizing: "border-box",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: vars.space["1"],
    paddingBlock: "0",
    paddingInline: vars.space["4"],
    border: "none",
    borderRadius: vars.radius.md,
    cursor: "pointer",
    fontSize: vars.typography.fontSize.lg,
    lineHeight: vars.typography.lineHeight.xl,
    color: vars.color.semantic.content.primary,
    background: "transparent",
    // 「添加」这类短词不该被折成两行。
    whiteSpace: "nowrap",
    selectors: {
      "&:focus-visible": {
        outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
        outlineOffset: vars.focusRing.offset,
      },
    },
  },
  variants: {
    variant: {
      primary: {
        // 主色按钮 = 上游 `--dsw-alias-button-primary-fill`（= brand-primary，中性黑 / 白对偶）。
        background: vars.color.semantic.background.primary.default,
        color: vars.color.semantic.content.onPrimary,
        "@media": {
          "(hover: hover)": {
            selectors: {
              [`&:hover${liveGate}`]: {
                // 上游 `--dsw-alias-button-primary-hover`（浅 bluish-750 / 深 bluish-100）。
                background: vars.color.semantic.background.primary.hover,
              },
            },
          },
        },
      },
      ghost: {
        "@media": {
          "(hover: hover)": {
            selectors: {
              [`&:hover${liveGate}`]: {
                background: vars.color.semantic.background.neutral.hover,
              },
            },
          },
        },
        selectors: {
          [`&:active${liveGate}`]: { background: vars.color.semantic.background.neutral.active },
        },
      },
      // 透明边框保住布局，内描边在分数宽度下仍然完整（上游同一手法）。
      outline: {
        border: "0.5px solid transparent",
        boxShadow: `inset 0 0 0 0.5px ${vars.color.semantic.border.strong}`,
        "@media": {
          "(hover: hover)": {
            selectors: {
              [`&:hover${liveGate}`]: {
                background: vars.color.semantic.background.neutral.hover,
              },
            },
          },
        },
      },
      toolbar: {
        background: vars.color.semantic.background.neutral.default,
        "@media": {
          "(hover: hover)": {
            selectors: {
              [`&:hover${liveGate}`]: {
                background: vars.color.semantic.background.neutral.subtle,
              },
            },
          },
        },
      },
    },
    size: {
      md: { height: "36px" },
      sm: {
        height: "28px",
        fontSize: vars.typography.fontSize.sm,
        lineHeight: vars.typography.lineHeight.md,
        paddingInline: vars.space["3"],
        borderRadius: vars.radius.sm,
      },
    },
    // `tone` 只有 `danger`：它在 compoundVariants 里把 primary 的填色换成错误色，自己不单独改别的档。
    tone: { danger: {} },
    disabled: { true: inactiveState },
    // pending：上游没有 pending 档，不另造视觉 —— 它本来就不可按（ui-sdk 同样落 aria-disabled）。
    pending: { true: inactiveState },
  },
  compoundVariants: [
    {
      variants: { variant: "primary", tone: "danger" },
      style: {
        background: vars.color.semantic.background.danger.default,
        // 危险档的 hover 也落在错误色上（不跳回主色 hover）。
        "@media": {
          "(hover: hover)": {
            selectors: {
              [`&:hover${liveGate}`]: { background: vars.color.semantic.background.danger.hover },
            },
          },
        },
      },
    },
  ],
  defaultVariants: { variant: "ghost", size: "md" },
});
