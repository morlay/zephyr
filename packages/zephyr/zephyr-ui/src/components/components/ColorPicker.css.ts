// 颜色选择：ui-sdk `color-picker` 的多 part 样式（slots = root / area / area-thumb / slider / slider-thumb / input）——
// 视觉自写（原 `ColorPicker.module.css`）：色域与色相滑块的底由 ui-sdk 写的渐变变量
// （`--color-area-background` / `--color-slider-background`，运行时内联写）铺，圆点照上游 `Switch.module.css` 的
// 圆形滑块档（前景色描边 + `shadow.sm`），文本框照上游 `Input.module.css` 的 `.wrap`（32px 高、0.5px 描边、
// `radius.md`、`background.surface` 底）。
// 变体只吃 ui-sdk `color-picker` 的 part state `disabled`（色域 / 滑块 / 文本框一起压到 `opacity.disabled`）。
import { style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 圆形滑块（色域上的 12px 点与色相滑块上的 14px 点同一档）：白描边（`content.onAccent` = 两模式同值的白，
 * 压在任意颜色上需要固定白，不能换深色模式近黑的 `onPrimary`）+ `shadow.sm`。 */
const thumbBase = {
  boxSizing: "border-box",
  border: `1.5px solid ${vars.color.semantic.content.onAccent}`,
  borderRadius: vars.radius.full,
  cornerShape: "round",
  boxShadow: vars.shadow.sm,
} as const;

/** 禁用档：不可拖、压到 `opacity.disabled`。 */
const inactiveState = {
  cursor: "not-allowed",
  opacity: vars.opacity.disabled,
} as const;

/** 颜色选择的 part：变体 `disabled` 吃 ui-sdk `color-picker` 的 part state。 */
export const colorPickerRecipe = slotsRecipe({
  slots: ["root", "area", "area-thumb", "slider", "slider-thumb", "input"],
  base: {
    root: { display: "inline-flex", flexDirection: "column", gap: vars.space["2"], minWidth: 0 },
    area: {
      flex: 1,
      boxSizing: "border-box",
      minWidth: 0,
      height: "120px",
      overflow: "hidden",
      borderRadius: vars.radius.md,
      // ui-sdk 在元素上内联写渐变（运行时变量）；没有渐变时落 `background.raised`。
      background: `var(--color-area-background, ${vars.color.semantic.background.raised})`,
      cursor: "crosshair",
    },
    "area-thumb": {
      ...thumbBase,
      width: "12px",
      height: "12px",
      // 圆点的位置由 ui-sdk 的内联坐标给，这里只让它的中心落在那个点上。
      translate: "-50% -50%",
      pointerEvents: "none",
    },
    slider: {
      position: "relative",
      flex: "none",
      boxSizing: "border-box",
      width: "12px",
      overflow: "hidden",
      borderRadius: vars.radius.full,
      cornerShape: "round",
      background: `var(--color-slider-background, ${vars.color.semantic.background.raised})`,
      cursor: "ns-resize",
    },
    "slider-thumb": {
      ...thumbBase,
      insetInlineStart: "50%",
      width: "14px",
      height: "14px",
      translate: "-50% 50%",
    },
    input: {
      boxSizing: "border-box",
      width: "100%",
      minWidth: 0,
      height: "32px",
      paddingBlock: 0,
      paddingInline: vars.space["2"],
      border: `0.5px solid ${vars.color.semantic.border.strong}`,
      borderRadius: vars.radius.md,
      background: vars.color.semantic.background.surface,
      color: vars.color.semantic.content.primary,
      fontFamily: "inherit",
      fontSize: vars.typography.fontSize.lg,
      lineHeight: vars.typography.lineHeight.xl,
      fontVariantNumeric: "tabular-nums",
      selectors: {
        "&:focus-visible": {
          outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
          outlineOffset: vars.focusRing.offset,
        },
      },
    },
  },
  variants: {
    disabled: {
      true: { area: inactiveState, slider: inactiveState, input: inactiveState },
    },
  },
});

/** 色域与色相滑块那一行：stretch 对齐、8px 缝。 */
export const colorPickerRowStyle = style({
  display: "flex",
  alignItems: "stretch",
  gap: vars.space["2"],
  minWidth: 0,
});
