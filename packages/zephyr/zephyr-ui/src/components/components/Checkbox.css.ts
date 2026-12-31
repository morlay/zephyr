// 勾选框：视觉重写自上游 `ui-primitives` 的 `Checkbox.module.css`（不再 import 上游表，token 换 our semantic）——
// 原 `Checkbox.extra.module.css` 的差异一并收进来：ui-sdk 的勾选框是 `<button role="checkbox">` + 一个指示器
// span（`data-slot="checkbox-indicator"`），没有可见的原生 input，所以上游按 `input:checked` / `input + .mark` /
// `input ~ .dash` / `:has(input:disabled)` 写的那几组状态规则，换成吃 ui-sdk `checkbox` 的 part state
// （`checked` / `indeterminate` / `disabled`，字段来自 `CheckboxState`）。
//
// 两个 recipe：`checkboxRecipe`（根 button：行布局 / 字色 / 焦点环 / 禁用档）与 `checkboxIndicatorRecipe`（方框：
// 16px 方框 + 勾 / 横线 + 选中与不确定态）。禁用视觉统一 our `opacity.disabled`（上游 0.5）。
import { globalStyle } from "@vanilla-extract/css";
import { recipe } from "@vanilla-extract/recipes";
import { vars } from "../../theme/tokens.ts";

/** 禁用档：禁用光标 + 0.4 透明（上游 `.checkbox:has(input:disabled)` 的 0.5 统一到 our 档）。 */
const inactiveState = {
  cursor: "default",
  opacity: vars.opacity.disabled,
} as const;

/** 勾选框根 recipe：ui-sdk `checkbox` 的 state `disabled`。根是 `button role=checkbox`，所以先复位 UA 样式。 */
export const checkboxRecipe = recipe({
  base: {
    boxSizing: "border-box",
    display: "inline-flex",
    alignItems: "center",
    gap: vars.space["2"],
    margin: 0,
    padding: 0,
    border: 0,
    background: "transparent",
    font: "inherit",
    fontSize: vars.typography.fontSize.lg,
    lineHeight: vars.typography.lineHeight.lg,
    color: vars.color.semantic.content.primary,
    cursor: "pointer",
    textAlign: "left",
    selectors: {
      "&:focus-visible": {
        outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
        outlineOffset: vars.focusRing.offset,
      },
    },
  },
  variants: {
    disabled: { true: inactiveState },
  },
});

/** 指示器（方框）recipe：ui-sdk `checkbox` 的 state `checked` / `indeterminate`。 */
export const checkboxIndicatorRecipe = recipe({
  base: {
    boxSizing: "border-box",
    display: "grid",
    placeItems: "center",
    flex: "none",
    width: "16px",
    height: "16px",
    border: `0.5px solid ${vars.color.semantic.border.strong}`,
    borderRadius: vars.radius.xs,
    background: vars.color.semantic.background.surface,
    // 勾 / 横线的颜色：主色上的前景（上游 `--dsw-alias-label-primary-foreground`）。
    color: vars.color.semantic.content.onPrimary,
    transition: `background-color ${vars.motion.duration.fast} ${vars.motion.ease.standard}, border-color ${vars.motion.duration.fast} ${vars.motion.ease.standard}`,
    "@media": {
      "(prefers-reduced-motion: reduce)": { transition: "none" },
      // 强制颜色模式下保住自绘方框与勾的颜色（上游那条 `appearance: auto` 落在原生 input 上，
      // 本包的方框是 span，没有 appearance 可落）。
      "(forced-colors: active)": { selectors: { "&": { forcedColorAdjust: "none" } } },
    },
  },
  variants: {
    checked: {
      true: {
        // 选中 / 不确定态：主色填充（上游 `--dsw-alias-button-primary-fill` = brand-primary）。
        borderColor: vars.color.semantic.background.primary.default,
        background: vars.color.semantic.background.primary.default,
      },
    },
    // 不确定态：同一条主色描边 + 填充，勾换成 8×2 的横线（上游 `.dash`）。
    indeterminate: {
      true: {
        borderColor: vars.color.semantic.background.primary.default,
        background: vars.color.semantic.background.primary.default,
        selectors: {
          "&::after": {
            content: '""',
            gridArea: "1 / 1",
            width: "8px",
            height: "2px",
            borderRadius: vars.radius.full,
            cornerShape: "round",
            background: vars.color.semantic.content.onPrimary,
          },
        },
      },
    },
  },
});

// 勾的显隐是后代选择器（`& > svg` 不是 VE 的 selectors 形态：`&` 必须是 target），走 globalStyle。
// 默认藏起来（上游 `.mark` 的 `visibility: hidden`）；ui-sdk 在选中时把 `data-checked` 落到指示器上，那时露出。
globalStyle(`${checkboxIndicatorRecipe.classNames.base} > svg`, {
  gridArea: "1 / 1",
  visibility: "hidden",
});
globalStyle(`${checkboxIndicatorRecipe.classNames.base}[data-checked] > svg`, {
  visibility: "visible",
});
