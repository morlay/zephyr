// 选项组：版式照上游 `ui-user-questions` 的 `QuestionComposer.module.css`（`.options` / `.optionRow` / `.option` /
// `.number` / `.checkbox` / `.optionLabel` / `.badge` / `.description` / `.customRow` / `.fieldInput`）。
// 本包是原生 `button` + `role=radio|checkbox`（不走 ui-sdk primitive，没有 part state 表），所以整份是纯 `style()`
// 常量 + 属性选择器（选中读 `data-selected`、禁读原生 `:disabled`）；`checkboxChecked` 仍是一枚常量类名，
// 因为勾选态落在 `::before` 上、`data-selected` 在行按钮上（不在勾选框上）。
//
// **不带外边距、不留自己的纵向内距**：题头 → 控件的间距由外层 `Fieldset` 的 `gap` 一处给（判据 `fieldset-spacing`）。
import { globalStyle, style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";

/** 一组选项（上游 `.options`）：一列、4px 缝；不带外边距与纵向内距。 */
export const choiceGroupStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: vars.space["1"],
  minWidth: 0,
  margin: 0,
  padding: 0,
});

/** 一行选项（上游 `.optionRow` + `.option` 并成一件）：40px 起高、浅底描边的卡片行。 */
export const choiceGroupChoiceStyle = style({
  display: "flex",
  alignItems: "flex-start",
  gap: vars.space["2"],
  width: "100%",
  minWidth: 0,
  minHeight: "40px",
  flexShrink: 0,
  boxSizing: "border-box",
  paddingBlock: vars.space["2"],
  paddingInlineEnd: vars.space["3"],
  paddingInlineStart: vars.space["2"],
  border: "0.5px solid transparent",
  borderRadius: vars.radius.md,
  background: "transparent",
  color: "inherit",
  font: "inherit",
  textAlign: "left",
  cursor: "pointer",
  transition: `background-color ${vars.motion.duration.fast} ${vars.motion.ease.standard}, border-color ${vars.motion.duration.fast} ${vars.motion.ease.standard}`,
  selectors: {
    "&:focus-visible": {
      outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
      outlineOffset: "-2px",
    },
    // 禁用：上游 `.option:disabled` 只给 cursor，本包补一档 0.4（与同包控件的禁用档一致）。
    "&:disabled": { cursor: "default", opacity: vars.opacity.disabled },
    // 选中（ui-sdk 之外的 DOM 属性 `data-selected`）：描边 + 浅底（上游 `.optionSelected`）。
    "&[data-selected='true']": {
      borderColor: vars.color.semantic.border.default,
      background: vars.color.semantic.background.neutral.hover,
    },
  },
  "@media": {
    "(hover: hover)": {
      selectors: {
        "&:hover:not(:disabled)": { background: vars.color.semantic.background.neutral.hover },
      },
    },
    "(prefers-reduced-motion: reduce)": { transition: "none" },
  },
});

/** 行首的序号方块（上游 `.number`）：20×20、平台底色、12px 数字、与首行文字对齐（2px 下移）。 */
export const choiceGroupNumberStyle = style({
  display: "grid",
  placeItems: "center",
  flex: "0 0 20px",
  width: "20px",
  height: "20px",
  marginBlockStart: "2px",
  borderRadius: vars.radius.xs,
  background: vars.color.semantic.background.subtle,
  color: vars.color.semantic.content.secondary,
  fontSize: vars.typography.fontSize.sm,
  fontWeight: vars.typography.fontWeight.medium,
  lineHeight: vars.typography.lineHeight.md,
});

/** 多选的勾选框座位（上游 `.checkbox`）：20px 座位里一个 14px 方框（`::before`），勾叠在同一格上（勾的颜色 = 主色上的前景）。 */
export const choiceGroupCheckboxStyle = style({
  display: "grid",
  placeItems: "center",
  flex: "0 0 20px",
  width: "20px",
  height: "20px",
  marginBlockStart: "2px",
  borderRadius: vars.radius.xs,
  color: vars.color.semantic.content.onPrimary,
  selectors: {
    "&::before": {
      content: '""',
      gridArea: "1 / 1",
      width: "14px",
      height: "14px",
      boxSizing: "border-box",
      border: `0.5px solid ${vars.color.semantic.border.strong}`,
      borderRadius: vars.radius.xs,
      transition: `background-color ${vars.motion.duration.fast} ${vars.motion.ease.standard}, border-color ${vars.motion.duration.fast} ${vars.motion.ease.standard}`,
    },
  },
  "@media": {
    "(prefers-reduced-motion: reduce)": { selectors: { "&::before": { transition: "none" } } },
  },
});

/** 勾选框的选中档（上游 `.checkboxChecked`）：方框换主色（黑 / 白）填充（勾的颜色统一在座上）。 */
export const choiceGroupCheckboxCheckedStyle = style({
  selectors: {
    "&::before": {
      borderColor: vars.color.semantic.background.primary.default,
      background: vars.color.semantic.background.primary.default,
    },
  },
});

/** 行内文字列（上游 `.optionCopy`）：吃满剩余宽度、baseline 换行。 */
export const choiceGroupCopyStyle = style({
  display: "flex",
  flex: 1,
  flexWrap: "wrap",
  alignItems: "baseline",
  columnGap: vars.space["2"],
  minWidth: 0,
});

/** 名称 + 徽标那一行（上游 `.optionLine`）：baseline 换行，行内缝 2px 是布局尺寸。 */
export const choiceGroupLineStyle = style({
  display: "flex",
  maxWidth: "100%",
  alignItems: "baseline",
  flexWrap: "wrap",
  rowGap: "2px",
  columnGap: vars.space["2"],
});

/** 选项名（上游 `.optionLabel`）：14/24/500 主字色。 */
export const choiceGroupLabelStyle = style({
  fontSize: vars.typography.fontSize.lg,
  lineHeight: vars.typography.lineHeight.xl,
  fontWeight: vars.typography.fontWeight.medium,
  color: vars.color.semantic.content.primary,
});

/** 「推荐」徽标（上游 `.badge`）：11px business 蓝字 + 蓝浅底（上游 `--dsw-specific-sidebar-nav-item-active-accent` 底 +
 * `--dsw-alias-button-info-fill` 字 = deepseek 蓝，不是主色）、`radius.xs`。 */
export const choiceGroupBadgeStyle = style({
  paddingBlock: 0,
  paddingInline: vars.space["1"],
  borderRadius: vars.radius.xs,
  background: vars.color.semantic.background.accent.subtle,
  color: vars.color.semantic.content.accent,
  fontSize: vars.typography.fontSize.xs,
  lineHeight: vars.typography.lineHeight.md,
  fontWeight: vars.typography.fontWeight.semibold,
});

/** 选项描述（上游 `.description`）：13/20 三级字色。 */
export const choiceGroupDescriptionStyle = style({
  display: "block",
  minWidth: 0,
  color: vars.color.semantic.content.tertiary,
  fontSize: vars.typography.fontSize.md,
  lineHeight: vars.typography.lineHeight.lg,
  fontWeight: vars.typography.fontWeight.regular,
});

/** 自定义答案行（上游 `.customRow`）：与选项行同一款行（同一内距与描边），中间是无边框的自增文本域。 */
export const choiceGroupCustomRowStyle = style({
  display: "flex",
  alignItems: "flex-start",
  gap: vars.space["2"],
  width: "100%",
  minHeight: "40px",
  flexShrink: 0,
  boxSizing: "border-box",
  paddingBlock: vars.space["2"],
  paddingInlineEnd: vars.space["3"],
  paddingInlineStart: vars.space["2"],
  border: "0.5px solid transparent",
  borderRadius: vars.radius.md,
  transition: `background-color ${vars.motion.duration.fast} ${vars.motion.ease.standard}, border-color ${vars.motion.duration.fast} ${vars.motion.ease.standard}`,
  selectors: {
    "&:focus-within": {
      borderColor: vars.color.semantic.border.default,
      background: vars.color.semantic.background.neutral.hover,
    },
  },
  "@media": {
    "(hover: hover)": {
      selectors: {
        "&:hover": { background: vars.color.semantic.background.neutral.hover },
      },
    },
    "(prefers-reduced-motion: reduce)": { transition: "none" },
  },
});

/** 自增的一行文本域（上游 `.fieldInput`）：`field-sizing: content` 按内容长高（长到 6 行后在框内滚动）。 */
export const choiceGroupFieldStyle = style({
  display: "block",
  flex: 1,
  boxSizing: "border-box",
  width: "100%",
  minWidth: 0,
  padding: 0,
  font: "inherit",
  fontSize: vars.typography.fontSize.lg,
  lineHeight: vars.typography.lineHeight.xl,
  color: vars.color.semantic.content.primary,
  // 光标色：上游 `.fieldInput` 的 `caret-color: state-business-primary`（business 蓝，不是主色）。
  caretColor: vars.color.semantic.content.accent,
  border: "none",
  outline: "none",
  background: "transparent",
  resize: "none",
  fieldSizing: "content",
  maxHeight: "144px",
  overflowY: "auto",
  whiteSpace: "pre-wrap",
  wordBreak: "break-word",
  overflowWrap: "anywhere",
  selectors: {
    "&::placeholder": { color: vars.color.semantic.content.tertiary },
  },
});

// 勾叠在方框上（后代规则锚勾选框座位的常量类名）。
globalStyle(`${choiceGroupCheckboxStyle} > svg`, { gridArea: "1 / 1" });
