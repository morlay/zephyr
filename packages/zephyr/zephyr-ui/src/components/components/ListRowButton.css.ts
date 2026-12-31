// 行按钮：ui-sdk `button` 的一个 recipe（两档设计变体 `variant` = card / panel）+ 三个 `style()` 常量
// （图形槽 / 标签 / 副文案）—— 取值照上游：卡片行照 `ui-session-panel` 的 `ActivitySection.module.css`
// （`.rowLine` / `.rowBody`），面板行照 `ui-sidebar` 的 `SidebarRoot.module.css` 的 `.panelRow`（原
// `ListRowButton.module.css`）。上游把一行拆成「行容器 + 行主体按钮」，本包并成这一个行按钮。
// 变体还吃 ui-sdk `button` 的 part state `disabled` / `pending`（两种禁用落点同一档视觉）。
import { style } from "@vanilla-extract/css";
import { recipe } from "@vanilla-extract/recipes";
import { vars } from "../../theme/tokens.ts";

/** 悬停档的挡板：禁用（原生 disabled 与 focusableWhenDisabled 的 `aria-disabled`）时伪类仍会命中。 */
const liveGate = ":not(:disabled):not([aria-disabled='true'])";

/** 行按钮 recipe：设计变体 `variant`（card / panel）+ ui-sdk `button` 的 state `disabled` / `pending`。 */
export const listRowButtonRecipe = recipe({
  base: {
    display: "flex",
    alignItems: "center",
    width: "100%",
    boxSizing: "border-box",
    border: "none",
    background: "transparent",
    fontFamily: "inherit",
    textAlign: "left",
    cursor: "pointer",
    "@media": {
      "(hover: hover)": {
        selectors: {
          [`&:hover${liveGate}`]: { background: vars.color.semantic.background.neutral.hover },
        },
      },
    },
  },
  variants: {
    variant: {
      // 卡片里的列表行：8px 缝、8/8 内距、`radius.md`。
      card: {
        columnGap: vars.space["2"],
        paddingBlock: vars.space["2"],
        paddingInline: vars.space["2"],
        borderRadius: vars.radius.md,
      },
      // 面板行：6px 缝取整到 8、32px 起高、5/9 内距取整到 4/8、3px 透明描边内缩（上游三个侧栏变量落成具体值）。
      panel: {
        columnGap: vars.space["2"],
        minHeight: "32px",
        paddingBlock: vars.space["1"],
        paddingInline: vars.space["2"],
        borderInline: "3px solid transparent",
        borderRadius: vars.radius.md,
        backgroundClip: "padding-box",
        color: vars.color.semantic.content.primary,
        lineHeight: vars.typography.lineHeight.xl,
      },
    },
    // 禁用与 pending 同一档（ui-sdk 的 state.disabled 覆盖原生 disabled 与 `aria-disabled`）。
    disabled: {
      true: { cursor: "not-allowed", opacity: vars.opacity.disabled },
    },
    pending: {
      true: { cursor: "not-allowed", opacity: vars.opacity.disabled },
    },
  },
  defaultVariants: { variant: "card" },
});

/** 行首图形（卡片档）：business 蓝（上游 `state-business-primary`，不是主色）。 */
export const listRowButtonGlyphStyle = style({
  display: "inline-flex",
  flex: "none",
  alignItems: "center",
  justifyContent: "center",
  color: vars.color.semantic.content.accent,
});

/** 行首图形（面板档）：跟着行文字的颜色（照上游 `panelGlyph` 的继承色）。 */
export const listRowButtonPanelGlyphStyle = style({
  display: "inline-flex",
  flex: "none",
  alignItems: "center",
  justifyContent: "center",
  color: "inherit",
});

/** 行文字：吃满剩余宽度、单行截断。 */
export const listRowButtonLabelStyle = style({
  flex: 1,
  minWidth: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});

/** 卡片档的行文字档（13/18 主字色；面板行沿用行自己的字号）。 */
export const listRowButtonCardLabelStyle = style({
  fontSize: vars.typography.fontSize.md,
  lineHeight: vars.typography.lineHeight.md,
  color: vars.color.semantic.content.primary,
});

/** 行尾副文案（相对时间或箭头）：12/16 三级字色、6px 缝取整到 8。 */
export const listRowButtonMetaStyle = style({
  flex: "none",
  display: "inline-flex",
  alignItems: "center",
  columnGap: vars.space["2"],
  fontSize: vars.typography.fontSize.sm,
  lineHeight: vars.typography.lineHeight.xs,
  color: vars.color.semantic.content.tertiary,
});
