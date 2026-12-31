// 导航菜单：视觉自写（上游 `ui-primitives` 没有同名件）—— 面板材质复用 `surface.css.ts` 的 `surfaceRecipe`
// （`radius.lg` + 材质层，与 Menu / Select 同一份；`backdropFilter` 只有 `surface.css.ts` 一份），触发器照本包
// Pagination 的方按钮档（28px、`radius.sm`、hover 底），面板里的链接照 `Menu.css.ts` 的行档（8 内距、`radius.md`、
// 13/20）。
//
// 定位归 ui-sdk：视口是 popover（top layer + 内联 left/top），宽度读它写的 `--viewport-width`（测量前缺省按内容宽）。
// 多 part → `slotsRecipe`：slots 取 ui-sdk `navigation-menu` 的 part 名（root / list / item / content / viewport /
// link），变体 `current` 吃 `NavigationMenuLinkState`；触发器用 `style()` 常量（展开 / 禁用的 `data-open` /
// `data-disabled` 属性选择器在常量里），箭头随展开旋转走后代的 `globalStyle`（锚触发器的常量类名）。
import { globalStyle, style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 导航菜单的 part（root / list / item / content / viewport / link）：变体 `current` 吃 link part state。 */
export const navigationMenuRecipe = slotsRecipe({
  slots: ["root", "list", "item", "content", "viewport", "link"],
  base: {
    root: { display: "flex", flexDirection: "column", alignItems: "flex-start", minWidth: 0 },
    list: {
      display: "flex",
      alignItems: "center",
      gap: vars.space["1"],
      margin: 0,
      padding: 0,
      listStyle: "none",
    },
    item: { minWidth: 0 },
    content: { boxSizing: "border-box", padding: vars.space["1"] },
    // 视口：底色 / 阴影自给（材质层挂不上独立元素，模糊不搬）；宽度 / 高度读 ui-sdk 写的视口变量。
    viewport: {
      boxSizing: "border-box",
      width: "var(--viewport-width, max-content)",
      maxWidth: "calc(100vw - 24px)",
      height: "var(--viewport-height, auto)",
      overflow: "hidden",
      border: `0.5px solid ${vars.color.semantic.border.subtle}`,
      background: vars.color.semantic.background.raised,
      boxShadow: vars.shadow.xl,
    },
    link: {
      display: "flex",
      flexDirection: "column",
      rowGap: "2px",
      boxSizing: "border-box",
      minHeight: "34px",
      paddingBlock: vars.space["2"],
      paddingInline: vars.space["2"],
      borderRadius: vars.radius.md,
      color: vars.color.semantic.content.primary,
      fontSize: vars.typography.fontSize.md,
      lineHeight: vars.typography.lineHeight.lg,
      textDecoration: "none",
      cursor: "pointer",
      selectors: {
        "&:focus-visible": {
          outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
          outlineOffset: "-2px",
        },
      },
      "@media": {
        "(hover: hover)": {
          selectors: { "&:hover": { background: vars.color.semantic.background.neutral.hover } },
        },
      },
    },
  },
  variants: {
    // 当前页的链接（ui-sdk 落 `aria-current=page`）：铺底色。
    current: { true: { link: { background: vars.color.semantic.background.neutral.hover } } },
  },
});

/** 触发器（上游 `.trigger`）：28px 方按钮档、三级 / 二级字色；展开（`data-open`）铺底色。 */
export const navigationMenuTriggerStyle = style({
  display: "inline-flex",
  alignItems: "center",
  gap: vars.space["1"],
  boxSizing: "border-box",
  height: "28px",
  paddingBlock: 0,
  // 10px 取整到 our 刻度 12（等距取大）。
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
    "&[data-open]": {
      background: vars.color.semantic.background.neutral.hover,
      color: vars.color.semantic.content.primary,
    },
    "&[data-disabled]": { cursor: "not-allowed", opacity: vars.opacity.disabled },
    "&:focus-visible": {
      outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
      outlineOffset: "-2px",
    },
  },
  "@media": {
    "(hover: hover)": {
      selectors: {
        "&:hover:not([data-disabled])": {
          background: vars.color.semantic.background.neutral.hover,
          color: vars.color.semantic.content.primary,
        },
      },
    },
  },
});

/** 触发器上的箭头（上游 `.chevron`）：三级字色，展开时转 180°（后代的 `globalStyle`）。 */
export const navigationMenuChevronStyle = style({
  flex: "none",
  color: vars.color.semantic.content.tertiary,
});

/** 面板里的链接列（上游 `.links`）：一列、至少 200px 宽。 */
export const navigationMenuLinksStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: 0,
  minWidth: "200px",
  margin: 0,
  padding: 0,
  listStyle: "none",
});

/** 链接文字（上游 `.linkLabel`）：500 字重。 */
export const navigationMenuLinkLabelStyle = style({
  minWidth: 0,
  fontWeight: vars.typography.fontWeight.medium,
});

/** 链接说明（上游 `.linkDescription`）：12/18 三级字色。 */
export const navigationMenuLinkDescriptionStyle = style({
  minWidth: 0,
  color: vars.color.semantic.content.tertiary,
  fontSize: vars.typography.fontSize.sm,
  lineHeight: vars.typography.lineHeight.md,
});

// 展开的触发器里箭头转 180°（后代规则锚触发器的常量类名）。
globalStyle(`${navigationMenuTriggerStyle}[data-open] ${navigationMenuChevronStyle}`, {
  transform: "rotate(180deg)",
});
