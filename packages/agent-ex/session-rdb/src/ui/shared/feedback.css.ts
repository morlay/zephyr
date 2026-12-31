// 统一反馈面的文本格：占满行、可收缩，左对齐（父级居中时也不跟着居中）。
import { style } from "@vanilla-extract/css";

/** 反馈文案：吃掉剩下的宽度、能收缩（长文案不把重试按钮挤出去）。 */
export const feedbackTextStyle = style({
  flex: "1 1 auto",
  minWidth: 0,
  textAlign: "start",
});
