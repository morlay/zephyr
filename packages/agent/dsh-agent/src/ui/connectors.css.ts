// 连接器编辑器的排版补充：表单列宽、原生输入 / 下拉 / 多行框、动作行的贴右与加号按钮。
// 其余排版（列 / 行 / 间距 / 文案档）由 `@morlay/zephyr-ui` 的 `Stack` / `Row` / `Text` / `Button` 表达。
import { style } from "@vanilla-extract/css";
import { vars } from "@morlay/zephyr-ui/theme/tokens";

/** 表单列：520px 上限（宽表单不铺满整行）。 */
export const formStyle = style({ maxWidth: 520 });

/** 原生输入 / 下拉：透明底 + 0.5px 细线 + radius-md。 */
export const inputStyle = style({
  boxSizing: "border-box",
  width: "100%",
  padding: vars.space["2"],
  font: "inherit",
  fontSize: vars.typography.fontSize.md,
  color: vars.color.semantic.content.primary,
  background: "transparent",
  border: `0.5px solid ${vars.color.semantic.border.default}`,
  borderRadius: vars.radius.md,
  outline: "none",
});

/** 多行框：64px 起高、可纵向拉、等宽字（逐行一个参数 / 环境变量）。 */
export const textareaStyle = style({
  minHeight: 64,
  resize: "vertical",
  fontFamily: vars.typography.fontFamily.mono,
});

/** 动作行最后一个按钮贴右（删除与保存 / 放弃分开站）。 */
export const pushStyle = style({ marginLeft: "auto" });

/** 分组标题右侧的加号按钮（22px 方钮）。 */
export const addStyle = style({
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  width: 22,
  height: 22,
  padding: 0,
  border: "none",
  borderRadius: vars.radius.sm,
  background: "transparent",
  color: vars.color.semantic.content.secondary,
  font: "inherit",
  fontSize: vars.typography.fontSize.xl,
  cursor: "pointer",
});
