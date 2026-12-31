// 日期选择：视觉自写（上游 `ui-primitives` 没有同名件）—— 文本框外壳照上游 `Input.module.css` 的 `.wrap`（32px 高、
// 0.5px `border.strong` 描边、`radius.md`、`background.surface` 底、14/22 主字色），日历按钮照本包 Pagination 的
// 28×28 方按钮；浮层材质复用 `surface.css.ts` 的 `surfaceRecipe` / `surfaceMaterialStyle`（与 Select 同一做法），
// 网格与格子与同批 `Calendar.css.ts` 同一档。
//
// 多 part → `slotsRecipe`：slots 取 ui-sdk `date-picker` 的 part 名（root / input / trigger / content）；变体吃
// part state：`disabled`（外壳光标与 0.4 透明、触发器 default 光标）、`invalid`（输入文字换错误色）。
// 外壳行（`.field`）、头行 / 步进按钮 / 网格 / 星期行 / 格子用 `style()` 常量（格子是 ui-sdk 的 CalendarDay，状态读
// 它落的 `data-*` 属性：`data-selected` / `data-today` / `data-outside` / `data-disabled` / `data-unavailable`）。
import { globalStyle, style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 悬停档的挡板：禁用（含 focusableWhenDisabled 的 `aria-disabled`）时伪类仍会命中。 */
const liveGate = ":not(:disabled):not([aria-disabled='true'])";

/** 日期选择的 part（root / input / trigger / content）：变体 `disabled` / `invalid` 吃 part state。 */
export const datePickerRecipe = slotsRecipe({
  slots: ["root", "input", "trigger", "content"],
  base: {
    root: { display: "inline-flex", minWidth: 0 },
    input: {
      flex: 1,
      minWidth: 0,
      width: "11em",
      height: "30px",
      padding: 0,
      border: 0,
      outline: "none",
      background: "transparent",
      color: vars.color.semantic.content.primary,
      font: "inherit",
      fontSize: vars.typography.fontSize.lg,
      lineHeight: vars.typography.lineHeight.xl,
      fontVariantNumeric: "tabular-nums",
      selectors: {
        "&::placeholder": { color: vars.color.semantic.content.tertiary },
        "&:focus-visible": {
          outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
          outlineOffset: "-2px",
        },
      },
    },
    trigger: {
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      flex: "none",
      width: "28px",
      height: "28px",
      padding: 0,
      border: 0,
      borderRadius: vars.radius.sm,
      background: "transparent",
      color: vars.color.semantic.content.tertiary,
      cursor: "pointer",
      selectors: {
        "&:focus-visible": {
          outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
          outlineOffset: "-2px",
        },
      },
      "@media": {
        "(hover: hover)": {
          selectors: {
            [`&:hover${liveGate}`]: {
              background: vars.color.semantic.background.neutral.hover,
              color: vars.color.semantic.content.secondary,
            },
          },
        },
      },
    },
    // 浮层卡片：8 内距、`shadow.xl`（与 Calendar / Select 同一档）；圆角与材质层由 `surfaceRecipe` 给。
    content: {
      position: "fixed",
      display: "flex",
      flexDirection: "column",
      gap: vars.space["1"],
      boxSizing: "border-box",
      padding: vars.space["2"],
      border: 0,
      boxShadow: vars.shadow.xl,
    },
  },
  variants: {
    // 整件禁用：外壳不可点、0.4 透明；触发器 default 光标（透明度已在外壳上，不再叠一层）。
    disabled: {
      true: {
        root: { cursor: "not-allowed", opacity: vars.opacity.disabled },
        trigger: { cursor: "default" },
      },
    },
    // 输入的文字不是可选的日期：换错误色（ui-sdk 落 `data-invalid`）。
    invalid: { true: { input: { color: vars.color.semantic.content.danger } } },
  },
});

/** 外壳行（上游 `.field`）：包住输入框与日历按钮的 32px 外壳。 */
export const datePickerFieldStyle = style({
  display: "inline-flex",
  alignItems: "center",
  // 2px 缝小于 our 最小刻度，用列缝的布局尺寸摆出来。
  columnGap: "2px",
  boxSizing: "border-box",
  height: "32px",
  paddingBlock: 0,
  paddingInlineStart: vars.space["2"],
  paddingInlineEnd: "2px",
  minWidth: 0,
  border: `0.5px solid ${vars.color.semantic.border.strong}`,
  borderRadius: vars.radius.md,
  background: vars.color.semantic.background.surface,
  selectors: {
    "&:focus-within": { borderColor: vars.color.semantic.border.accent },
  },
});

/** 日历头行（上游 `.head`）：上月 / 标题 / 下月一行。 */
export const datePickerHeadStyle = style({
  display: "flex",
  alignItems: "center",
  gap: vars.space["1"],
  minWidth: 0,
});

/** 月标题（上游 `.heading`）：13/20/500 主字色、居中。 */
export const datePickerHeadingStyle = style({
  flex: 1,
  margin: 0,
  color: vars.color.semantic.content.primary,
  fontSize: vars.typography.fontSize.md,
  lineHeight: vars.typography.lineHeight.lg,
  fontWeight: vars.typography.fontWeight.medium,
  textAlign: "center",
});

/** 步进按钮（上游 `.step`）：28×28 方按钮、三级字色、`radius.sm`。 */
export const datePickerStepStyle = style({
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  flex: "none",
  width: "28px",
  height: "28px",
  padding: 0,
  border: 0,
  borderRadius: vars.radius.sm,
  background: "transparent",
  color: vars.color.semantic.content.tertiary,
  cursor: "pointer",
  selectors: {
    "&:focus-visible": {
      outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
      outlineOffset: vars.focusRing.offset,
    },
    "&:disabled": { cursor: "default", opacity: vars.opacity.disabled },
    "&[aria-disabled='true']": { cursor: "default", opacity: vars.opacity.disabled },
  },
  "@media": {
    "(hover: hover)": {
      selectors: {
        [`&:hover${liveGate}`]: {
          background: vars.color.semantic.background.neutral.hover,
          color: vars.color.semantic.content.secondary,
        },
      },
    },
  },
});

/** 网格（上游 `.grid`）：等分列、折叠边框。 */
export const datePickerGridStyle = style({
  width: "100%",
  borderCollapse: "collapse",
  tableLayout: "fixed",
});

/** 星期行（上游 `.weekdays`）：className 落在 `<thead>` 上，星期格 `<th>` 是 ui-sdk 渲染的后代。 */
export const datePickerWeekdaysStyle = style({ width: "100%" });

globalStyle(`${datePickerWeekdaysStyle} th`, {
  width: "32px",
  paddingBlockEnd: vars.space["1"],
  color: vars.color.semantic.content.tertiary,
  fontSize: vars.typography.fontSize.sm,
  lineHeight: vars.typography.lineHeight.md,
  fontWeight: vars.typography.fontWeight.regular,
  textAlign: "center",
});

/** 日期格（上游 `.day`）：32px 方块，状态读 ui-sdk 落的 `data-*` 属性（今日 / 选中 / 外月 / 禁用 / 不可用）。 */
export const datePickerDayStyle = style({
  width: "32px",
  height: "32px",
  padding: 0,
  boxSizing: "border-box",
  borderRadius: vars.radius.sm,
  color: vars.color.semantic.content.primary,
  fontSize: vars.typography.fontSize.md,
  lineHeight: vars.typography.lineHeight.lg,
  fontVariantNumeric: "tabular-nums",
  textAlign: "center",
  cursor: "pointer",
  selectors: {
    "&:focus-visible": {
      outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
      outlineOffset: "-2px",
    },
    "&[data-today]": {
      color: vars.color.semantic.content.accent,
      fontWeight: vars.typography.fontWeight.medium,
    },
    "&[data-selected]": {
      // 选中日：主色（黑 / 白）底 + 主色上的前景（与 Calendar 选中档同一档；今日仍用 business 蓝字区分）。
      background: vars.color.semantic.background.primary.default,
      color: vars.color.semantic.content.onPrimary,
      fontWeight: vars.typography.fontWeight.medium,
    },
    "&[data-outside]": { color: vars.color.semantic.content.tertiary },
    "&[data-disabled]": { cursor: "default", opacity: vars.opacity.disabled },
    "&[data-unavailable]": { cursor: "default", opacity: vars.opacity.disabled },
  },
  "@media": {
    "(hover: hover)": {
      selectors: {
        "&:hover:not([data-disabled]):not([data-unavailable])": {
          background: vars.color.semantic.background.neutral.hover,
        },
        "&[data-selected]:hover": {
          background: vars.color.semantic.background.primary.default,
          color: vars.color.semantic.content.onPrimary,
        },
      },
    },
  },
});
