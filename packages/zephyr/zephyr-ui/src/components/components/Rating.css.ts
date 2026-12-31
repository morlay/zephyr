// 评分：上游 `ui-primitives` 没有同名件，视觉自写（原 `Rating.module.css`）—— 每颗星 20px 的格子，星形用
// `clip-path` 画（主题精灵里没有 star 字形），未填充用 `border.default`（上游 `--dsw-alias-border-l2`）、
// 填充与悬停预览用 `background.warning.default`（上游 `--dsw-alias-state-warn-primary`）；禁用 0.4，焦点环挂在
// ui-sdk 的 radio 上（它盖在星上、内联绝对定位）。
//
// ui-sdk `rating` 的 slot 只有根（没有 `rating-item` / `rating-radio` 这样的 part 类名可以挂），星与 radio 都是它
// 渲染的后代元素 —— 所以这里是一个 `style()` 常量 + `globalStyle` 的后代规则（VE 的 selectors 只允许指向本类）。
// 星的状态读 ui-sdk 落的 `data-filled` / `data-partial` / `data-highlighted` / `data-disabled` 属性。
import { globalStyle, style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";

/** 星行（上游 `.root`）：行内居中、星间 2px 缝（小于 our 最小刻度，用列缝的布局尺寸）。 */
export const ratingStyle = style({
  display: "inline-flex",
  alignItems: "center",
  columnGap: "2px",
  minWidth: 0,
});

/** 一颗星（ui-sdk 的 `data-slot="rating-item"`）：20px 格子、星形居中。 */
globalStyle(`${ratingStyle} [data-slot="rating-item"]`, {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  flex: "none",
  width: "20px",
  height: "20px",
});

/** 星形：16px 的五角星（`clip-path` 画，无颜色字面量），未填充是灰底。 */
globalStyle(`${ratingStyle} [data-slot="rating-item"]::before`, {
  content: '""',
  width: "16px",
  height: "16px",
  background: vars.color.semantic.border.default,
  clipPath:
    "polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)",
});

/** 填充与悬停预览（ui-sdk 的 `data-filled` / `data-partial` / `data-highlighted`）：星形换成状态色。 */
globalStyle(
  `${ratingStyle} [data-slot="rating-item"]:is([data-filled], [data-partial], [data-highlighted])::before`,
  { background: vars.color.semantic.background.warning.default },
);

/** 禁用档：星形降到 our 禁用浓度（上游 0.4 同一档）。 */
globalStyle(`${ratingStyle} [data-slot="rating-item"][data-disabled]::before`, {
  opacity: vars.opacity.disabled,
});

/** 焦点：ui-sdk 的 radio 是盖在星上的 button（内联绝对定位），环挂在它自己身上。 */
globalStyle(`${ratingStyle} [data-slot="rating-radio"]:focus-visible`, {
  outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
  outlineOffset: "-2px",
});
