// 数字输入：ui-sdk `number-input` 的多 part 样式（slots = root / group / control / increment / decrement）——
// 视觉自写（原 `NumberInput.module.css`）：外壳与文字照上游 `Input.module.css` 的 `.wrap` / `.input`
// （32px 高、0.5px `border.strong` 描边、`radius.md`、`background.surface` 底、14/24 主字色、三级字色 placeholder）；
// 步进按钮是 20×20 的小方按钮（`radius.sm`、hover 底、禁用 `opacity.disabled`）。
// 变体吃 ui-sdk `number-input` 的 part state `disabled`（按钮到边界时 state.disabled 也为真，两种禁用落点归一）。
import { style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 悬停档的挡板：禁用（原生 disabled 与 `aria-disabled`）时伪类仍会命中。 */
const liveGate = ":not(:disabled):not([aria-disabled='true'])";

/** 步进按钮（加一 / 减一同一份）：20×20 方按钮，hover 底，focus-visible 环内缩 2px。 */
const stepBase = {
  flex: "none",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  width: "20px",
  height: "20px",
  padding: 0,
  border: 0,
  borderRadius: vars.radius.sm,
  background: "transparent",
  color: vars.color.semantic.content.secondary,
  cursor: "pointer",
  selectors: {
    "&:focus-visible": {
      outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
      outlineOffset: "-2px",
    },
  },
  "@media": {
    "(hover: hover)": {
      selectors: {
        [`&:hover${liveGate}`]: { background: vars.color.semantic.background.neutral.hover },
      },
    },
  },
} as const;

/** 数字输入的 part：变体 `disabled` 吃 ui-sdk `number-input` 的 part state。 */
export const numberInputRecipe = slotsRecipe({
  slots: ["root", "group", "control", "increment", "decrement"],
  base: {
    root: { display: "inline-flex", minWidth: 0 },
    group: {
      boxSizing: "border-box",
      display: "inline-flex",
      alignItems: "center",
      // 2px 的缝小于 our 最小刻度，用布局尺寸给（不取整）。
      columnGap: "2px",
      height: "32px",
      paddingBlock: 0,
      paddingInline: `${vars.space["2"]} ${vars.space["1"]}`,
      border: `0.5px solid ${vars.color.semantic.border.strong}`,
      borderRadius: vars.radius.md,
      background: vars.color.semantic.background.surface,
      selectors: {
        "&:focus-within": { borderColor: vars.color.semantic.border.accent },
      },
    },
    control: {
      flex: 1,
      minWidth: 0,
      width: "100%",
      padding: 0,
      border: "none",
      outline: "none",
      background: "transparent",
      fontFamily: "inherit",
      fontSize: vars.typography.fontSize.lg,
      lineHeight: vars.typography.lineHeight.xl,
      color: vars.color.semantic.content.primary,
      selectors: {
        "&::placeholder": { color: vars.color.semantic.content.tertiary },
      },
      "@media": {
        "(pointer: coarse)": { fontSize: vars.typography.fontSize.xl },
      },
    },
    increment: stepBase,
    decrement: stepBase,
  },
  variants: {
    disabled: {
      true: {
        // 整个控件禁用：文字降一档、不是文本光标（外壳描边与底色保持，与上游 Input 的只读 / 禁用同口径）。
        control: { color: vars.color.semantic.content.tertiary, cursor: "not-allowed" },
        increment: { cursor: "default", opacity: vars.opacity.disabled },
        decrement: { cursor: "default", opacity: vars.opacity.disabled },
      },
    },
  },
});

/** 加一档的箭头：把向下的 chevron 转 180° 当上箭头。 */
export const numberInputFlipStyle = style({ transform: "rotate(180deg)" });
