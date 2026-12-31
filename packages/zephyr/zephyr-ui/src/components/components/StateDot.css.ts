// 状态点：10px 槽位里画一个实心圆，颜色说状态（四档语义色）。取值照上游 `ui-primitives` 的
// `StateDot.module.css`（槽位 + 20% 内缩的圆）：边长由组件写 inline 尺寸，圆是 `::after` 的
// `currentColor`，`data-state` 换语义档。
// 圆点是「实质无上限半径」（`vars.radius.full` = 999px）：主题的 corner-shape 会把 superellipse 铺到
// 所有元素与伪元素上，这里必须 opt out（`corner-shape: round`），否则被拉成方圆形。
// 纯静态（状态挂 `data-state` 属性，不是 ui-sdk part state）：`style()` 常量 + selectors。
import { style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";

/** 状态点：槽位 + 圆点（`::after` 20% 内缩）与四档语义色。 */
export const stateDotStyle = style({
  position: "relative",
  display: "inline-block",
  flex: "none",
  selectors: {
    "&::after": {
      content: "",
      position: "absolute",
      inset: "20%",
      borderRadius: vars.radius.full,
      cornerShape: "round",
      background: "currentColor",
    },
    '&[data-state="done"]': { color: vars.color.semantic.content.success },
    '&[data-state="warning"]': { color: vars.color.semantic.content.warning },
    '&[data-state="error"]': { color: vars.color.semantic.content.danger },
    '&[data-state="idle"]': { color: vars.color.semantic.content.tertiary },
  },
});
