// 触发菜单：ui-sdk `trigger-menu` 的输入框 recipe + 一组 `globalStyle` 的 `data-slot` 钩子。
// 视觉自写（原 `TriggerMenu.module.css`）：输入框照上游 `Input.module.css` 的 `.wrap`（0.5px `border.strong` 描边、
// `radius.md`、`background.surface` 底、14/24），行照上游 `Menu.module.css` 的行档（34px 起高、8/8 内距、
// `radius.md`、13/20、`data-highlighted` 铺 hover 底）。
//
// 建议浮层由 ui-sdk 自己渲染（挂在光标上的 popover、进 body 的 top layer）—— 它不在本包的根节点里，
// 挂不上类名，只能用 ui-sdk 的 `data-slot` 属性当钩子。材质因此落 `background.raised` + `shadow.xl`，
// **不搬模糊**：`backdrop-filter` 只有 `surface.css.ts` 一份（那里有独立材质层元素，这里的浮层没有）。
import { globalStyle, style } from "@vanilla-extract/css";
import { recipe } from "@vanilla-extract/recipes";
import { vars } from "../../theme/tokens.ts";

/** 输入框 recipe：`open` 吃 ui-sdk `trigger-menu` 的 input part state（打开时描边换聚焦蓝 `border.accent`）。 */
export const triggerMenuInputRecipe = recipe({
  base: {
    display: "block",
    boxSizing: "border-box",
    width: "100%",
    paddingBlock: vars.space["2"],
    paddingInline: vars.space["3"],
    border: `0.5px solid ${vars.color.semantic.border.strong}`,
    borderRadius: vars.radius.md,
    background: vars.color.semantic.background.surface,
    color: vars.color.semantic.content.primary,
    fontFamily: "inherit",
    fontSize: vars.typography.fontSize.lg,
    lineHeight: vars.typography.lineHeight.xl,
    resize: "none",
    selectors: {
      "&:focus-visible": {
        outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
        outlineOffset: vars.focusRing.offset,
      },
      "&::placeholder": { color: vars.color.semantic.content.tertiary },
    },
  },
  variants: {
    open: { true: { borderColor: vars.color.semantic.border.accent } },
  },
});

/** 读屏状态（计数 / 加载）：视觉隐藏，只给读屏。 */
export const triggerMenuStatusStyle = style({
  position: "absolute",
  width: "1px",
  height: "1px",
  // 1px 的外距用布局尺寸（不取整）。
  marginBlock: "-1px",
  marginInline: "-1px",
  padding: 0,
  overflow: "hidden",
  clipPath: "inset(50%)",
  whiteSpace: "nowrap",
  border: 0,
});

// 建议浮层（ui-sdk 自己渲染）：卡片底色 / 描边 / 圆角 / 阴影、行与空态、分组标题与分隔线。
globalStyle('[data-slot="trigger-menu-content"]', {
  boxSizing: "border-box",
  display: "flex",
  flexDirection: "column",
  gap: 0,
  minWidth: "200px",
  maxHeight: "280px",
  padding: vars.space["1"],
  overflowY: "auto",
  border: `0.5px solid ${vars.color.semantic.border.subtle}`,
  borderRadius: vars.radius.lg,
  background: vars.color.semantic.background.raised,
  boxShadow: vars.shadow.xl,
});

globalStyle('[data-slot="trigger-menu-item"]', {
  boxSizing: "border-box",
  display: "flex",
  alignItems: "center",
  gap: vars.space["2"],
  minHeight: "34px",
  paddingBlock: vars.space["2"],
  paddingInline: vars.space["2"],
  borderRadius: vars.radius.md,
  color: vars.color.semantic.content.primary,
  fontSize: vars.typography.fontSize.md,
  lineHeight: vars.typography.lineHeight.lg,
  cursor: "pointer",
});

// 键盘走位与指针经过都落 `data-highlighted`（part state 的 highlighted），所以不另写 `:hover`。
globalStyle('[data-slot="trigger-menu-item"][data-highlighted]', {
  background: vars.color.semantic.background.neutral.hover,
});

globalStyle('[data-slot="trigger-menu-item"][data-disabled]', {
  cursor: "not-allowed",
  opacity: vars.opacity.disabled,
});

globalStyle('[data-slot="trigger-menu-empty"]', {
  paddingBlock: vars.space["2"],
  paddingInline: vars.space["2"],
  color: vars.color.semantic.content.tertiary,
  fontSize: vars.typography.fontSize.md,
  lineHeight: vars.typography.lineHeight.lg,
});

globalStyle('[data-slot="trigger-menu-group-label"]', {
  paddingBlock: `${vars.space["2"]} ${vars.space["1"]}`,
  paddingInline: vars.space["2"],
  color: vars.color.semantic.content.tertiary,
  fontSize: vars.typography.fontSize.sm,
  lineHeight: vars.typography.lineHeight.md,
});

globalStyle('[data-slot="trigger-menu-separator"]', {
  height: "0.5px",
  marginBlock: vars.space["1"],
  marginInline: 0,
  background: vars.color.semantic.border.default,
});
