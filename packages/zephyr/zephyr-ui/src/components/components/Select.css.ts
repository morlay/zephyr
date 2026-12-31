// 下拉选择：视觉自写（上游 `ui-primitives` 没有同名片）—— 浮层材质复用 `surface.css.ts` 的 `surfaceRecipe` /
// `surfaceMaterialStyle`（与 Menu 同一份），触发按钮外壳照上游 `Input.module.css` 的 `.wrap`（32px 高、0.5px
// `border.strong` 描边、`radius.md`、`background.surface` 底）；行与行文字 / 勾复用 `Menu.css.ts` 的
// `menuItemRecipe` / `menuItemLabelStyle` / `menuCheckStyle`（34px 行高、13/20、`radius.md`、hover 底、禁用 0.4）。
//
// 多 part → `slotsRecipe`：slots 取 ui-sdk `select` 的 part 名（trigger / value / content）；变体吃
// `SelectTriggerState` 的 part state：`open`（展开时描边换聚焦蓝 `border.accent`）/ `disabled` / `placeholder`（未选的字色）。
// 列表（`.list`）与箭头（`.chevron`）不是 ui-sdk 的 slot，用 `style()` 常量。
import { style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 悬停档的挡板：禁用（含 focusableWhenDisabled 的 `aria-disabled`）时伪类仍会命中。 */
const liveGate = ":not(:disabled):not([aria-disabled='true'])";

/** 下拉选择的 part（trigger / value / content）：变体吃 `SelectTriggerState`（open / disabled / placeholder）。 */
export const selectRecipe = slotsRecipe({
  slots: ["trigger", "value", "content"],
  base: {
    trigger: {
      display: "inline-flex",
      alignItems: "center",
      gap: vars.space["2"],
      height: "32px",
      minWidth: 0,
      boxSizing: "border-box",
      paddingBlock: 0,
      paddingInline: vars.space["2"],
      border: `0.5px solid ${vars.color.semantic.border.strong}`,
      borderRadius: vars.radius.md,
      background: vars.color.semantic.background.surface,
      color: vars.color.semantic.content.primary,
      font: "inherit",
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
            [`&:hover${liveGate}`]: { background: vars.color.semantic.background.neutral.hover },
          },
        },
      },
    },
    value: {
      flex: 1,
      minWidth: 0,
      overflow: "hidden",
      textOverflow: "ellipsis",
      whiteSpace: "nowrap",
      textAlign: "left",
      fontSize: vars.typography.fontSize.lg,
      lineHeight: vars.typography.lineHeight.xl,
    },
    // 浮层卡片：几何照上游 `.list`（4px 内距、`shadow.xl`）；圆角与材质层由 `surfaceRecipe` 给。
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
    // 展开时描边换聚焦蓝 `border.accent`（与上游 Input 的聚焦档同值，不是主色）。
    open: { true: { trigger: { borderColor: vars.color.semantic.border.accent } } },
    disabled: {
      true: { trigger: { cursor: "not-allowed", opacity: vars.opacity.disabled } },
    },
    // 未选：触发按钮显示提示文字（三级字色）。
    placeholder: { true: { trigger: { color: vars.color.semantic.content.tertiary } } },
  },
});

/** 选项列表（上游 `.list`）：一列、可滚动（不是 ui-sdk 的 slot）。 */
export const selectListStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: 0,
  minHeight: 0,
  overflowY: "auto",
});

/** 触发按钮上的箭头（上游 `.chevron`）：二级字色、不参与收缩。 */
export const selectChevronStyle = style({
  flex: "none",
  color: vars.color.semantic.content.secondary,
});
