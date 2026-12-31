// 标签：一段给控件命名的文字（`<label>`）。dsh 没有独立的同名 label 件（label 的字号档写在各表单表里），
// 视觉自写 —— 主字色 + 13 / 20 / 500（照上游 `ConfigField.module.css` 的 `.head label`，落 our 刻度）。
// 纯静态（label 没有 part state）：`style()` 常量，不是 recipe。
import { style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";

/** 标签文字的样式（主字色 + 13/20/500）。 */
export const labelStyle = style({
  color: vars.color.semantic.content.primary,
  fontSize: vars.typography.fontSize.md,
  lineHeight: vars.typography.lineHeight.lg,
  fontWeight: vars.typography.fontWeight.medium,
});
