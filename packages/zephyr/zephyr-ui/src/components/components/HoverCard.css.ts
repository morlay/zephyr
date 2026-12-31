// 悬停卡：视觉重写自上游 `ui-primitives` 的 `HoverCard.module.css`（不再 import 上游表，token 换 our semantic）——
// 原 `HoverCard.extra.module.css` 的卡片宽度与触发按钮一并收进来。
//
// 上游的卡是定宽 244px 的预览卡、靠 CSS anchor positioning（`.compact` 的 `position-area` 与 `@position-try`）摆位；
// ui-sdk 的卡是 popover（top layer + 内联 left/top 的最终坐标），宽度随内容 —— 所以定宽与那套 anchor 定位不搬。
// 卡片材质（底色 / 模糊 / 圆角 / 层叠隔离）复用 `surface.css.ts` 的 `surfaceRecipe` 与 `surfaceMaterialStyle`
// （与菜单族同一份），本文件只写卡片的几何与阴影、以及触发按钮（上游默认是 `a`，本包换成 `button`）。
//
// recipe 吃 ui-sdk `hover-card` 的 content part state `open`：退场期（open 为 false、元素还挂着）淡到透明，
// 对应上游 `.preview[data-closing]`。
import { style } from "@vanilla-extract/css";
import { recipe } from "@vanilla-extract/recipes";
import { vars } from "../../theme/tokens.ts";

/** 触发按钮（上游 `.root` 的宿主是 `<a>`）：虚线下划线的链接外观 + 焦点环。 */
export const hoverCardTriggerStyle = style({
  display: "inline-flex",
  alignItems: "center",
  gap: vars.space["1"],
  padding: 0,
  border: 0,
  background: "transparent",
  color: vars.color.semantic.content.link,
  font: "inherit",
  cursor: "pointer",
  textDecoration: "underline dotted",
  textUnderlineOffset: "2px",
  selectors: {
    "&:focus-visible": {
      outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
      outlineOffset: vars.focusRing.offset,
    },
  },
});

/** 卡片 recipe（上游 `.card` 的几何）：12 16 内距、`shadow.lg`（上游 `shadow-lv3`）、宽度随内容。 */
export const hoverCardRecipe = recipe({
  base: {
    boxSizing: "border-box",
    // popover 的 UA 定位被 ui-sdk 的 reset 压掉，这里给 fixed（坐标由 ui-sdk 内联写 left/top）。
    position: "fixed",
    width: "max-content",
    minWidth: "200px",
    maxWidth: "min(320px, calc(100vw - 24px))",
    paddingBlock: vars.space["3"],
    paddingInline: vars.space["4"],
    boxShadow: vars.shadow.lg,
    transition: `opacity ${vars.motion.duration.fast} ${vars.motion.ease.standard}`,
    "@media": {
      "(prefers-reduced-motion: reduce)": { transition: "none" },
    },
  },
  variants: {
    // ui-sdk `hover-card` 的 content state：退场期（open=false）淡到透明、不再吃指针（上游 `.preview[data-closing]`）。
    open: {
      true: {},
      false: { opacity: 0, pointerEvents: "none" },
    },
  },
});
