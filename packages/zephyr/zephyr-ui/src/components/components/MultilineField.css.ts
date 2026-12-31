// 多行文本：官方通用表单只有单行控件，这个按上游 `QuestionComposer.module.css` 的自由输入块画
// （`.customBlock` 的 radius-lg / min-height 64 / padding 8px 12px，`.fieldInput` 的 14px / 24px 行高）。
// 纯静态：禁用与焦点都是原生伪类（`<textarea>` 自己落原生 `disabled`），走 selectors，不用 recipe。
import { style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";

/** 多行文本域的样式（8/12 内距、14/24、radius-lg、0.5px 描边、禁用 0.4、焦点环内缩 2px）。 */
export const multilineFieldStyle = style({
  boxSizing: "border-box",
  width: "100%",
  minHeight: "64px",
  padding: `${vars.space["2"]} ${vars.space["3"]}`,
  fontFamily: "inherit",
  fontSize: vars.typography.fontSize.lg,
  lineHeight: vars.typography.lineHeight.xl,
  color: vars.color.semantic.content.primary,
  background: vars.color.semantic.background.raised,
  border: `0.5px solid ${vars.color.semantic.border.strong}`,
  borderRadius: vars.radius.lg,
  resize: "vertical",
  selectors: {
    "&:disabled": {
      cursor: "not-allowed",
      opacity: vars.opacity.disabled,
    },
    "&:focus-visible": {
      outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
      outlineOffset: "-2px",
    },
  },
});
