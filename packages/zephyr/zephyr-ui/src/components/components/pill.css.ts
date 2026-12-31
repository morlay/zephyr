// 可选中胶囊（`Toggle` / `ToggleGroup` 共用）：视觉重写自上游 `ui-primitives` 的 `Pill.module.css`（不再 import
// 上游表，token 换 our semantic）—— 原 `Toggle.extra.module.css` 的按下档一并收进来，按下不再是 `[data-pressed]`
// 差异规则，而是 recipe 吃 ui-sdk `toggle` 的 part state。
//
// variants 吃 ui-sdk `toggle` 的 state：`pressed`（按下：主字色 + ghost-active 底 + 内描边）与 `disabled`
// （禁用光标 + `opacity.disabled`）。上游用 `.interactive` 类表达「可交互」，本包两颗消费方都是按钮，直接并进 base。
// 悬停档在 `@media (hover: hover)` 的 selectors 里给，挡板排掉禁用与按下（按下态悬停不跳回普通底）。
// 胶囊圆角是 `radius.full` + `corner-shape: round`（opt out 全局 superellipse）。
import { recipe } from "@vanilla-extract/recipes";
import { vars } from "../../theme/tokens.ts";

/** 悬停档的挡板：禁用（原生 disabled 或组内 `aria-disabled`）与按下（`data-pressed` / `aria-pressed`）都不跳 hover 底。 */
const hoverGate =
  ":not(:disabled):not([aria-disabled='true']):not([data-pressed]):not([aria-pressed='true'])";

/** 胶囊 recipe：ui-sdk `toggle` 的 state `pressed` / `disabled`。 */
export const pillRecipe = recipe({
  base: {
    boxSizing: "border-box",
    display: "inline-flex",
    alignItems: "center",
    gap: vars.space["1"],
    height: "24px",
    paddingBlock: 0,
    paddingInline: vars.space["2"],
    border: "none",
    borderRadius: vars.radius.full,
    cornerShape: "round",
    fontSize: vars.typography.fontSize.sm,
    lineHeight: vars.typography.lineHeight.md,
    color: vars.color.semantic.content.secondary,
    background: vars.color.semantic.background.raised,
    cursor: "pointer",
    selectors: {
      "&:focus-visible": {
        outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
        outlineOffset: vars.focusRing.offset,
      },
    },
    "@media": {
      "(hover: hover)": {
        selectors: {
          [`&:hover${hoverGate}`]: { background: vars.color.semantic.background.neutral.hover },
        },
      },
    },
  },
  variants: {
    pressed: {
      true: {
        color: vars.color.semantic.content.primary,
        background: vars.color.semantic.background.neutral.active,
        boxShadow: `inset 0 0 0 1px ${vars.color.semantic.border.strong}`,
      },
    },
    disabled: {
      true: { cursor: "default", opacity: vars.opacity.disabled },
    },
  },
});
