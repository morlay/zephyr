// 菜单（`Menu` / `Menubar` 共用）：视觉重写自上游 `ui-primitives` 的 `Menu.module.css`（不再 import 上游表，
// token 换 our semantic）。浮层材质（卡片底色 / 模糊 / 圆角）在 `surface.css.ts`，这里只写菜单自己的部分：
// 卡片列表、行、行文字、勾、分隔线与分组标题。
//
// 行是一个 recipe，variants 两层：
//   · 设计变体：`tone="danger"`（破坏性行：错误色文字 + 错误色 tint 的悬停 / 高亮底）；
//   · ui-sdk `menu` 的 part state：`highlighted` / `disabled` / `pending`（ui-sdk 的键盘高亮落 `data-highlighted`、
//     禁用落 `aria-disabled` / 原生 disabled、动作在跑落 `data-pending`，TSX 直接传 state）。
// 焦点：行的高亮就是焦点指示，`:focus-visible` 铺同一条底并去掉浏览器环（上游同一手法）；悬停档在
// `@media (hover: hover)` 的 selectors 里给，挡板排掉禁用与 aria-disabled。
//
// 上游没进本表的部分（`style-map.ts` 里写清）：`.portal` / `.submenu` 那一套 CSS anchor positioning（定位归
// ui-sdk 的 popover + 内联坐标）、`.viewport` / `data-slot-item` 的插槽分隔线、快捷键槽 `.shortcut`。
import { style } from "@vanilla-extract/css";
import { recipe } from "@vanilla-extract/recipes";
import { vars } from "../../theme/tokens.ts";

/** 锚点外壳（上游 `.root`）：行内盒子，菜单贴着它开（定位由 ui-sdk 的内联坐标给）。 */
export const menuAnchorStyle = style({
  position: "relative",
  display: "inline-flex",
});

/** 卡片列表（上游 `.list`）：4px 内距、竖列、`shadow.xl`（上游 `elevation-prominent`）；卡片是 popover，定位给 `fixed`。 */
export const menuListStyle = style({
  boxSizing: "border-box",
  position: "fixed",
  display: "flex",
  flexDirection: "column",
  gap: 0,
  padding: vars.space["1"],
  border: 0,
  background: "transparent",
  boxShadow: vars.shadow.xl,
  minWidth: "min(144px, calc(100vw - 24px))",
  maxWidth: "min(360px, calc(100vw - 24px))",
  zIndex: vars.zIndex.dropdown,
});

/** 悬停档的挡板：禁用（含 focusableWhenDisabled 的 `aria-disabled`）时伪类仍会命中，这里挡住。 */
const liveGate = ":not(:disabled):not([aria-disabled='true'])";

/** 禁用 / pending 的同一档视觉（禁用光标 + `opacity.disabled`）。 */
const inactiveState = {
  cursor: "not-allowed",
  opacity: vars.opacity.disabled,
} as const;

/** 破坏性行的悬停 / 高亮底：上游 `interactive-bg-hover-danger` 无直接 token，落 `content.danger` 的 10% tint。 */
const dangerTint = `color-mix(in srgb, ${vars.color.semantic.content.danger} 10%, transparent)`;

/** 一行菜单（上游 `.item`）：设计变体 `tone`（danger）+ ui-sdk `menu` 的 state `highlighted` / `disabled` / `pending`。 */
export const menuItemRecipe = recipe({
  base: {
    boxSizing: "border-box",
    display: "flex",
    alignItems: "center",
    gap: vars.space["2"],
    width: "100%",
    minHeight: "34px",
    paddingBlock: vars.space["2"],
    paddingInline: vars.space["2"],
    border: "none",
    borderRadius: vars.radius.md,
    background: "transparent",
    cursor: "pointer",
    fontSize: vars.typography.fontSize.md,
    lineHeight: vars.typography.lineHeight.lg,
    color: vars.color.semantic.content.primary,
    textAlign: "left",
    selectors: {
      "&:focus-visible": {
        background: vars.color.semantic.background.neutral.hover,
        outline: "none",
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
  variants: {
    highlighted: {
      true: { background: vars.color.semantic.background.neutral.hover },
    },
    disabled: { true: inactiveState },
    // 上游没有 pending 档：与禁用同一档（ui-sdk 落 `aria-disabled` + `data-pending`，动作在跑时不可再选）。
    pending: { true: inactiveState },
    tone: {
      danger: {
        color: vars.color.semantic.content.danger,
        selectors: {
          "&:focus-visible": { background: dangerTint },
        },
        "@media": {
          "(hover: hover)": {
            selectors: {
              [`&:hover${liveGate}`]: { background: dangerTint },
            },
          },
        },
      },
    },
  },
  compoundVariants: [
    {
      variants: { tone: "danger", highlighted: true },
      style: { background: dangerTint },
    },
  ],
});

/** 行文字（上游 `.itemLabel`）：吃满剩余宽度、单行截断（带说明的两行行走 `menuStackedLabelStyle`）。 */
export const menuItemLabelStyle = style({
  flex: 1,
  minWidth: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});

/** 行尾勾（上游 `.check`）：14px 方盒、主字色。 */
export const menuCheckStyle = style({
  flex: "none",
  width: "14px",
  height: "14px",
  color: vars.color.semantic.content.primary,
});

// 两行行（名称 + 说明，原 `Menu.extra.module.css`）：上游式单行设计（`nowrap` + ellipsis）在 `menuItemLabelStyle`，
// 带说明的行换 `menuStackedLabelStyle` —— 说明必须能折行，否则长说明会把菜单撑出 `max-width: min(360px, …)`、
// 出现横向滚动条。行内缝 2px 小于 our 最小刻度，用 `rowGap` 的布局尺寸（与 SegmentedControl 的列缝同一手法）。

/** 两行行的文字列：吃满剩余宽度、列排（名称 + 说明）、允许折行。 */
export const menuStackedLabelStyle = style({
  flex: 1,
  minWidth: 0,
  display: "flex",
  flexDirection: "column",
  rowGap: "2px",
  whiteSpace: "normal",
});

/** 两行行的名称（上游 `.stackedName`）：14/20 主字色。 */
export const menuStackedNameStyle = style({
  color: vars.color.semantic.content.primary,
  fontSize: vars.typography.fontSize.lg,
  lineHeight: vars.typography.lineHeight.lg,
});

/** 两行行的说明（上游 `.stackedDescription`）：12/18 三级字色、允许折行（长词也断）。 */
export const menuStackedDescriptionStyle = style({
  color: vars.color.semantic.content.tertiary,
  fontSize: vars.typography.fontSize.sm,
  lineHeight: vars.typography.lineHeight.md,
  whiteSpace: "normal",
  overflowWrap: "anywhere",
});

/** 分隔线（上游 `.separator`）：0.5px 的 `border.default`（上游 `border-l2`）、与行内容左右对齐。 */
export const menuSeparatorStyle = style({
  height: "0.5px",
  marginBlock: vars.space["1"],
  marginInline: vars.space["2"],
  background: vars.color.semantic.border.default,
});

/** 分组标题（上游 `.label`）：非交互的小字、内距与行对齐。 */
export const menuGroupLabelStyle = style({
  paddingBlock: vars.space["2"],
  paddingInline: vars.space["2"],
  fontSize: vars.typography.fontSize.xs,
  lineHeight: vars.typography.lineHeight.xs,
  color: vars.color.semantic.content.tertiary,
});
