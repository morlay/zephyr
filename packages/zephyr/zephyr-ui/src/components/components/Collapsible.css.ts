// 可折叠块：ui-sdk `collapsible` 的多 part 样式（slots = root / trigger / panel）——
// 视觉自写（原 `Collapsible.module.css`）：行头与同批 `Accordion` 同一档（40px 起高、`space.2` `space.3` 内距、
// `radius.md`、hover 底），折叠体 13/20 三级字色。
// 变体只吃 ui-sdk `collapsible` 的 part state `disabled`（原生 disabled 与禁用 fieldset 都归 `state.disabled`）；
// 展开（`state.open`）不改这两块的视觉 —— 展开时 chevron 换向是 `open` props 驱动的常量类。
// 折叠体关闭时 ui-sdk 写 `hidden` 属性（UA 的 `display: none` 生效）—— 这里不给 panel 设 display。
import { style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 悬停档的挡板：禁用（含 `aria-disabled`）时伪类仍会命中，这里挡住。 */
const liveGate = ":not(:disabled):not([aria-disabled='true'])";

/** 可折叠块的 part（root / trigger / panel）：变体 `disabled` 吃 ui-sdk `collapsible` 的 part state。 */
export const collapsibleRecipe = slotsRecipe({
  slots: ["root", "trigger", "panel"],
  base: {
    root: { display: "flex", flexDirection: "column", minWidth: 0 },
    trigger: {
      boxSizing: "border-box",
      display: "flex",
      alignItems: "center",
      gap: vars.space["2"],
      width: "100%",
      minWidth: 0,
      minHeight: "40px",
      paddingBlock: vars.space["2"],
      paddingInline: vars.space["3"],
      border: 0,
      borderRadius: vars.radius.md,
      background: "transparent",
      color: vars.color.semantic.content.primary,
      fontFamily: "inherit",
      fontSize: vars.typography.fontSize.lg,
      lineHeight: vars.typography.lineHeight.xl,
      fontWeight: vars.typography.fontWeight.medium,
      textAlign: "left",
      cursor: "pointer",
      transition: `background-color ${vars.motion.duration.fast} ${vars.motion.ease.standard}`,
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
        "(prefers-reduced-motion: reduce)": { transition: "none" },
      },
    },
    panel: {
      minWidth: 0,
      paddingBlockEnd: vars.space["3"],
      paddingInline: vars.space["3"],
      color: vars.color.semantic.content.tertiary,
      fontSize: vars.typography.fontSize.md,
      lineHeight: vars.typography.lineHeight.lg,
    },
  },
  variants: {
    disabled: {
      true: { trigger: { cursor: "default", opacity: vars.opacity.disabled } },
    },
  },
});

/** 触发器上的文案：吃满剩余宽度、单行截断。 */
export const collapsibleTitleStyle = style({
  flex: 1,
  minWidth: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});

/** 折叠箭头：三级字色、缓动换向（展开档由 `open` props 加 `collapsibleChevronOpenStyle`）。 */
export const collapsibleChevronStyle = style({
  flex: "none",
  color: vars.color.semantic.content.tertiary,
  transition: `transform ${vars.motion.duration.fast} ${vars.motion.ease.standard}`,
  "@media": { "(prefers-reduced-motion: reduce)": { transition: "none" } },
});

/** 展开时的箭头（转 180°）。 */
export const collapsibleChevronOpenStyle = style({ transform: "rotate(180deg)" });
