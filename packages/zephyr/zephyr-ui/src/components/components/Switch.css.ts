// 开关：视觉重写自上游 `ui-primitives` 的 `Switch.module.css`（胶囊轨道 + 圆形滑块，
// 两者都 opt out 全局 superellipse：`corner-shape: round`）。
// variants 吃 ui-sdk `switch` 的 state（`checked` / `disabled`）—— 轨道与滑块各一个 recipe，TSX 直接传 state。
// 滑块的内缩改用绝对定位的「布局尺寸」摆（上游的 2px padding 小于我们 4px 的最小刻度，不取整）。
// 动效：滑块位移走 `vars.motion.duration.fast` / `ease.standard`（上游 120ms ease，同量级）。
import { recipe } from "@vanilla-extract/recipes";
import { vars } from "../../theme/tokens.ts";

/** 轨道 recipe：`checked` 换主色底（上游 `--dsw-alias-brand-primary`，中性黑 / 白）、`disabled` 落默认光标 + 0.4 透明。 */
export const switchRecipe = recipe({
  base: {
    boxSizing: "border-box",
    position: "relative",
    flex: "0 0 auto",
    width: "36px",
    height: "20px",
    border: "0",
    borderRadius: vars.radius.full,
    cornerShape: "round",
    background: vars.color.semantic.border.strong,
    cursor: "pointer",
    selectors: {
      "&:focus-visible": {
        outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
        outlineOffset: vars.focusRing.offset,
      },
    },
  },
  variants: {
    checked: {
      true: { background: vars.color.semantic.background.primary.default },
    },
    disabled: {
      true: { cursor: "default", opacity: vars.opacity.disabled },
    },
  },
});

/** 滑块 recipe：`checked` 时右移 16px（36 - 2×2 - 16）并换主色上的前景（上游 `label-primary-foreground`：浅白 / 深黑）；圆点 opt out superellipse。 */
export const switchThumbRecipe = recipe({
  base: {
    position: "absolute",
    top: "2px",
    left: "2px",
    display: "block",
    width: "16px",
    height: "16px",
    borderRadius: vars.radius.full,
    cornerShape: "round",
    // 未选中档的滑块：上游 `--dsw-alias-switch-thumb`（浅 bluish-00 / 深 bluish-400，都浅色），取白近似。
    background: vars.color.semantic.content.onAccent,
    transition: `transform ${vars.motion.duration.fast} ${vars.motion.ease.standard}`,
  },
  variants: {
    checked: {
      true: {
        transform: "translateX(16px)",
        background: vars.color.semantic.content.onPrimary,
      },
    },
  },
});
