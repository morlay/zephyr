// 设置页右栏的内容槽：撑满内容列，让插件空态能垂直居中（内容列的内距、滚动与左列导航归 `PageLayout`）。
import { style } from "@vanilla-extract/css";

/** 右栏内容槽（占满剩下的高度与宽度）。 */
export const contentStyle = style({
  display: "flex",
  flex: "1 1 auto",
  flexDirection: "column",
  minWidth: 0,
  minHeight: 0,
});
