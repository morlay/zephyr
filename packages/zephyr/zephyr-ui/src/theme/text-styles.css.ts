// 排版 role（Panda 的 `textStyles` 口径）：命名排版组合，返回类名，不是 CSS 变量。
//
// 上一轮裁决「排版 role 不 token 化」的落地：用基础刻度 `vars.typography.*` 组合成 `style()`；
// 不做 markdown 专用角色（h1..h6 / 引用 / 代码块那些归 markdown 自己或后续按需建）。
import { style } from "@vanilla-extract/css";
import { vars } from "./tokens.ts";

/** 排版 role 的类名集合（八个：heading1..3 / title / body / label / caption / code）。 */
export const textStyle = {
  /** 一级标题：24/32 粗体紧字距。 */
  heading1: style({
    fontFamily: vars.typography.fontFamily.sans,
    fontSize: vars.typography.fontSize["3xl"],
    lineHeight: vars.typography.lineHeight["3xl"],
    fontWeight: vars.typography.fontWeight.bold,
    letterSpacing: vars.typography.letterSpacing.tight,
  }),
  /** 二级标题：20/28 半粗紧字距。 */
  heading2: style({
    fontFamily: vars.typography.fontFamily.sans,
    fontSize: vars.typography.fontSize["2xl"],
    lineHeight: vars.typography.lineHeight["2xl"],
    fontWeight: vars.typography.fontWeight.semibold,
    letterSpacing: vars.typography.letterSpacing.tight,
  }),
  /** 三级标题：16/24 半粗紧字距。 */
  heading3: style({
    fontFamily: vars.typography.fontFamily.sans,
    fontSize: vars.typography.fontSize.xl,
    lineHeight: vars.typography.lineHeight.xl,
    fontWeight: vars.typography.fontWeight.semibold,
    letterSpacing: vars.typography.letterSpacing.tight,
  }),
  /** 标题：14/20 半粗。 */
  title: style({
    fontFamily: vars.typography.fontFamily.sans,
    fontSize: vars.typography.fontSize.lg,
    lineHeight: vars.typography.lineHeight.lg,
    fontWeight: vars.typography.fontWeight.semibold,
    letterSpacing: vars.typography.letterSpacing.normal,
  }),
  /** 正文：14/20。 */
  body: style({
    fontFamily: vars.typography.fontFamily.sans,
    fontSize: vars.typography.fontSize.lg,
    lineHeight: vars.typography.lineHeight.lg,
    fontWeight: vars.typography.fontWeight.regular,
    letterSpacing: vars.typography.letterSpacing.normal,
  }),
  /** 标签（表单标签 / 小标题）：13/18 中粗。 */
  label: style({
    fontFamily: vars.typography.fontFamily.sans,
    fontSize: vars.typography.fontSize.md,
    lineHeight: vars.typography.lineHeight.md,
    fontWeight: vars.typography.fontWeight.medium,
    letterSpacing: vars.typography.letterSpacing.normal,
  }),
  /** 说明文字：12/16。 */
  caption: style({
    fontFamily: vars.typography.fontFamily.sans,
    fontSize: vars.typography.fontSize.sm,
    lineHeight: vars.typography.lineHeight.sm,
    fontWeight: vars.typography.fontWeight.regular,
    letterSpacing: vars.typography.letterSpacing.normal,
  }),
  /** 行内代码：等宽 12/16。 */
  code: style({
    fontFamily: vars.typography.fontFamily.mono,
    fontSize: vars.typography.fontSize.sm,
    lineHeight: vars.typography.lineHeight.sm,
    fontWeight: vars.typography.fontWeight.regular,
    letterSpacing: vars.typography.letterSpacing.normal,
  }),
};
