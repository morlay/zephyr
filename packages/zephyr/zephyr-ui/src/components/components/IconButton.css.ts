// 图标按钮：坐进会话动作行的那一个（几何照上游 ui-chat 的 `.action`，框架层不依赖业务包 —— 数值搬进本表）。
// 颜色取 `content.primary`：与同包 `Button` 的图标同色——上游 `.action` 的 `label-tertiary` 在我们的语义里是
// 混了 72% 透明的 `content.tertiary`（页面上一片淡灰），与同行的普通按钮图标（primary）对不上。
// 28×28 跟内容字号缩放、6px 内距（我们的 4px 刻度取整成 `space.2`；宽高与图标尺寸都固定，内距只影响居中）、
// 15px 图标，hover 时底色与文字色一起跳一档。它只服务这一行，所以没有形状 / 尺寸档位。
// variants 吃 ui-sdk `button` 的 state（`disabled` / `pending`）：ui-sdk 在 `focusableWhenDisabled` 与 pending 下
// 不落原生 `disabled`，改落 `aria-disabled` + `data-disabled` / `data-pending` —— 禁用视觉由 state 直接进 recipe。
// 焦点环不在这里写：主题的 `:focus-visible` 已经统一了颜色与线宽（与上游 focus.css 同口径）。
import { globalStyle } from "@vanilla-extract/css";
import { recipe } from "@vanilla-extract/recipes";
import { vars } from "../../theme/tokens.ts";

/** 禁用 / pending 的同一档视觉（禁用光标 + 0.4 透明）。 */
const inactiveState = {
  cursor: "not-allowed",
  opacity: vars.opacity.disabled,
} as const;

/** 图标按钮 recipe：`disabled` / `pending` 吃 ui-sdk button 的 part state。 */
export const iconButtonRecipe = recipe({
  base: {
    boxSizing: "border-box",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: "calc(28px + var(--dsh-content-font-delta, 0px))",
    height: "calc(28px + var(--dsh-content-font-delta, 0px))",
    padding: vars.space["2"],
    color: vars.color.semantic.content.primary,
    background: "transparent",
    border: "none",
    borderRadius: vars.radius.sm,
    cursor: "pointer",
    // 触屏没有 hover：只在真能悬停的设备上给这一档（上游同一个媒体查询）。
    "@media": {
      "(hover: hover)": {
        selectors: {
          "&:hover:not(:disabled):not([aria-disabled='true'])": {
            background: vars.color.semantic.background.neutral.hover,
          },
        },
      },
    },
  },
  variants: {
    disabled: { true: inactiveState },
    pending: { true: inactiveState },
  },
});

// 图标跟着内容字号缩放（与上游 `.action svg` 同一个算式）：调用方不再传图标尺寸。
// 后代选择器不是 VE 的 selectors 形态（`&` 必须是 target），走 globalStyle。
globalStyle(`${iconButtonRecipe.classNames.base} svg`, {
  width: "calc(15px + var(--dsh-content-font-delta, 0px))",
  height: "calc(15px + var(--dsh-content-font-delta, 0px))",
});
