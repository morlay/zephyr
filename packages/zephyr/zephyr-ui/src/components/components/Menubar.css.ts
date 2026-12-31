// 菜单栏：行与卡片复用 `Menu.css.ts`（与本包 `Menu` 同一份）与 `surface.css.ts`（浮层材质）—— 原来那份
// `Menubar.module.css` 只剩菜单栏外框与触发器（触发器照本包 `NavigationMenu` 的触发器档：28px 高、`radius.sm`、
// hover 底、展开时铺底色）。
//
// 两个 recipe（各有自己的 part state）：
//   · `menubarRecipe`：外框，变体 `orientation` 吃 ui-sdk `menubar` 的 part state（竖排换列）；
//   · `menubarTriggerRecipe`：触发器，变体 `open` / `disabled` 吃 ui-sdk `menu` 的 trigger part state（展开铺底色、
//     禁用 0.4）。两个 primitive 的字段名都在 `menubar` 的 state 表里（`orientation` / `open` / `disabled`），
//     所以这一份 `.css.ts` 落到 `menubar` 这一个 primitive。
//
// 悬停档在 `@media (hover: hover)` 的 selectors 里给，挡板排掉 `aria-disabled` / `data-disabled`（ui-sdk 的禁用
// 不是原生 disabled）。
import { recipe } from "@vanilla-extract/recipes";
import { vars } from "../../theme/tokens.ts";

/** 菜单栏外框：变体 `orientation`（竖排换列、行内拉伸）。 */
export const menubarRecipe = recipe({
  base: {
    display: "inline-flex",
    alignItems: "center",
    // 2px 缝小于 our 最小刻度，用列缝的布局尺寸（与 Pagination / NavigationMenu 的触发器档同值）。
    columnGap: "2px",
    boxSizing: "border-box",
    minWidth: 0,
  },
  variants: {
    orientation: {
      horizontal: {},
      vertical: {
        flexDirection: "column",
        alignItems: "stretch",
        rowGap: "2px",
      },
    },
  },
});

/** 触发器：变体 `open`（展开铺 hover 底、字色抬一档）与 `disabled`（禁用光标 + 0.4）。 */
export const menubarTriggerRecipe = recipe({
  base: {
    display: "inline-flex",
    alignItems: "center",
    boxSizing: "border-box",
    height: "28px",
    paddingBlock: 0,
    paddingInline: vars.space["3"],
    border: 0,
    borderRadius: vars.radius.sm,
    background: "transparent",
    color: vars.color.semantic.content.secondary,
    font: "inherit",
    fontSize: vars.typography.fontSize.md,
    lineHeight: vars.typography.lineHeight.lg,
    whiteSpace: "nowrap",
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
          "&:hover:not(:disabled):not([aria-disabled='true']):not([data-disabled])": {
            background: vars.color.semantic.background.neutral.hover,
            color: vars.color.semantic.content.primary,
          },
        },
      },
    },
  },
  variants: {
    open: {
      true: {
        background: vars.color.semantic.background.neutral.hover,
        color: vars.color.semantic.content.primary,
      },
    },
    disabled: {
      true: { cursor: "not-allowed", opacity: vars.opacity.disabled },
    },
  },
});
