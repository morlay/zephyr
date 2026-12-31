// 自动补全：视觉自写（上游 `ui-primitives` 没有同名片）—— 外壳照上游 `Input.module.css` 的 `.wrap`（32px 高、
// 0.5px `border.strong` 描边、`radius.md`、`background.surface` 底、14/22 主字色），尾部展开按钮照
// `SearchField.module.css` 的 `.clear`（24×24、`radius.sm`、hover 底、focus-visible 环内缩 2px）；浮层材质复用
// `surface.css.ts` 的 `surfaceRecipe` / `surfaceMaterialStyle`，行照 `Menu.css.ts` 的 `menuItemRecipe` 档，
// 匹配到的片段（ui-sdk 包在 `<mark>` 里）用 business 蓝文字标出、不铺底（信息高亮，不是主色）。
//
// 多 part → `slotsRecipe`：slots 取 ui-sdk `autocomplete` 的 part 名（input / content —— 它没有 `root` 槽）；
// 变体 `disabled` 吃 `AutocompleteInputState` 的 part state（输入文字降一档）。外壳的 div 用 `style()` 常量。
import { globalStyle, style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";
import { menuItemLabelStyle } from "./Menu.css.ts";

/** 悬停档的挡板：禁用（含 focusableWhenDisabled 的 `aria-disabled`）时伪类仍会命中。 */
const liveGate = ":not(:disabled):not([aria-disabled='true'])";

/** 自动补全的 part（input / content）：变体 `disabled` 吃 ui-sdk `autocomplete` 的 input part state。 */
export const autocompleteRecipe = slotsRecipe({
  slots: ["input", "content"],
  base: {
    input: {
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
        // 触屏（coarse 指针）上 16px 字号避免 iOS 聚焦自动放大。
        "(pointer: coarse)": { fontSize: vars.typography.fontSize.xl },
      },
    },
    // 浮层卡片：几何照上游 `Menu.module.css` 的 `.list`（4px 内距、`shadow.xl`）；定位归 ui-sdk 的 popover。
    content: {
      position: "fixed",
      display: "flex",
      flexDirection: "column",
      gap: 0,
      boxSizing: "border-box",
      padding: vars.space["1"],
      border: 0,
      boxShadow: vars.shadow.xl,
      maxHeight: "min(320px, calc(100dvh - 24px))",
    },
  },
  variants: {
    // 禁用：输入文字降一档（上游 `.root[data-disabled] .input` 的后代规则改 state 变体）。
    disabled: { true: { input: { color: vars.color.semantic.content.tertiary } } },
  },
});

/** 外壳（上游 `.root`）：32px 高、`radius.md`、`background.surface` 底（ui-sdk `autocomplete` 没有 root 槽）。 */
export const autocompleteRootStyle = style({
  display: "flex",
  alignItems: "center",
  // 2px 缝小于 our 最小刻度，用列缝的布局尺寸摆出来。
  columnGap: "2px",
  height: "32px",
  minWidth: 0,
  paddingBlock: 0,
  paddingInlineStart: vars.space["2"],
  paddingInlineEnd: vars.space["1"],
  boxSizing: "border-box",
  border: `0.5px solid ${vars.color.semantic.border.strong}`,
  borderRadius: vars.radius.md,
  background: vars.color.semantic.background.surface,
  selectors: {
    "&:focus-within": { borderColor: vars.color.semantic.border.accent },
    "&[data-disabled]": { cursor: "not-allowed" },
  },
});

/** 尾部展开按钮（上游 `.toggle`）：24×24 方按钮、二级字色。 */
export const autocompleteToggleStyle = style({
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  flex: "none",
  width: "24px",
  height: "24px",
  padding: 0,
  border: "none",
  borderRadius: vars.radius.sm,
  background: "transparent",
  color: vars.color.semantic.content.secondary,
  cursor: "pointer",
  selectors: {
    "&:focus-visible": {
      outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
      outlineOffset: "-2px",
    },
    "&:disabled": { cursor: "default", opacity: vars.opacity.disabled },
  },
  "@media": {
    "(hover: hover)": {
      selectors: {
        [`&:hover${liveGate}`]: { background: vars.color.semantic.background.neutral.hover },
      },
    },
  },
});

/** 建议列表（上游 `.list`）：一列、可滚动（不是 ui-sdk 的 slot）。 */
export const autocompleteListStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: 0,
  minHeight: 0,
  overflowY: "auto",
});

/** 空列表提示（上游 `.empty`）：13/20 三级字色。 */
export const autocompleteEmptyStyle = style({
  paddingBlock: vars.space["2"],
  paddingInline: vars.space["2"],
  fontSize: vars.typography.fontSize.md,
  lineHeight: vars.typography.lineHeight.lg,
  color: vars.color.semantic.content.tertiary,
});

// 匹配到的片段（ui-sdk 包在 `<mark>` 里）：business 蓝文字标出、不铺底（信息高亮，不是主色；后代规则锚菜单行文字的常量类名）。
globalStyle(`${menuItemLabelStyle} mark`, {
  background: "transparent",
  color: vars.color.semantic.content.accent,
  fontWeight: "inherit",
});
