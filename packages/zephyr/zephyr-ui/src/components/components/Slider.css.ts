// 滑块：上游 `ui-primitives` 没有同名件，视觉自写（原 `Slider.module.css`）—— 4px 轨道（`radius.full` 胶囊配
// `corner-shape: round`、`background.raised` 底）、主色指示条（位置与宽度由 ui-sdk 的内联样式给）、16px 圆形滑块
// （`background.surface` 底 + `border.strong` 描边 + `shadow.sm`，上游 `--dsw-shadow-lv1`）。
//
// 多 part → `slotsRecipe`：slots 取 ui-sdk `slider` 的 part 名（root / control / track / indicator / thumb / value）；
// 变体 `disabled` 吃 ui-sdk `slider` 的 part state（ui-sdk 落 `aria-disabled` + `data-disabled`），一份变体同时给
// 轨道 / 滑块 / 指示条的禁用视觉。
//
// 焦点落在 ui-sdk 那个隐藏的原生 range 上（`data-slot="slider-thumb-input"`），环用 `:has()` 挂到滑块上 —— 那是
// 后代 + 伪类的组合，VE 的 selectors 只允许指向本类，所以走 `globalStyle`（选择器用 ui-sdk 落的 data-slot）。
import { globalStyle } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 滑块的 part（root / control / track / indicator / thumb / value）：变体 `disabled`。 */
export const sliderRecipe = slotsRecipe({
  slots: ["root", "control", "track", "indicator", "thumb", "value"],
  base: {
    root: {
      display: "flex",
      alignItems: "center",
      gap: vars.space["3"],
      minWidth: 0,
    },
    control: {
      position: "relative",
      display: "flex",
      flex: 1,
      alignItems: "center",
      minWidth: 0,
      height: "20px",
    },
    track: {
      width: "100%",
      height: "4px",
      borderRadius: vars.radius.full,
      cornerShape: "round",
      background: vars.color.semantic.background.raised,
    },
    indicator: {
      borderRadius: vars.radius.full,
      cornerShape: "round",
      // 主色指示条（不是 business 蓝）：上游没有同名件，按主色角色取 primary。
      background: vars.color.semantic.background.primary.default,
    },
    thumb: {
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      boxSizing: "border-box",
      width: "16px",
      height: "16px",
      border: `0.5px solid ${vars.color.semantic.border.strong}`,
      borderRadius: vars.radius.full,
      cornerShape: "round",
      background: vars.color.semantic.background.surface,
      boxShadow: vars.shadow.sm,
    },
    value: {
      flex: "none",
      minWidth: "2.5em",
      color: vars.color.semantic.content.tertiary,
      fontSize: vars.typography.fontSize.md,
      lineHeight: vars.typography.lineHeight.lg,
      fontVariantNumeric: "tabular-nums",
      textAlign: "right",
    },
  },
  variants: {
    disabled: {
      true: {
        track: { opacity: vars.opacity.disabled },
        thumb: {
          borderColor: vars.color.semantic.border.strong,
          background: vars.color.semantic.background.raised,
          boxShadow: "none",
        },
        indicator: { background: vars.color.semantic.border.default },
      },
    },
  },
});

// 焦点环挂在滑块上（焦点元素是 ui-sdk 藏在滑块里的原生 range）。
globalStyle(
  `[data-slot="slider"]:has([data-slot="slider-thumb-input"]:focus-visible) [data-slot="slider-thumb"]`,
  {
    outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
    outlineOffset: "2px",
  },
);
