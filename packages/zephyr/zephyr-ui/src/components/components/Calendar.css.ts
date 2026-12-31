// 日历：视觉自写（上游 `ui-primitives` 没有同名件）—— 卡片照本包浮层卡片（8 内距、`radius.lg`、0.5px
// `border.default` 描边、`background.surface` 底），格子 32px（`radius.sm`、hover 底、选中主色（黑 / 白）底 + 主色上的前景、
// 今日 business 蓝字、
// 外月三级字色、禁用 / 不可用 0.4），步进按钮照本包 Pagination 的 28×28 方按钮。
//
// 多 part → `slotsRecipe`：slots 取 ui-sdk `calendar` 的 part 名（root / heading / grid / day）；
// 变体吃 `CalendarDayState` 的 part state：`today` / `selected` / `outside` / `disabled` / `unavailable`
// （TSX 走 `className={(state) => …}`）。步进按钮与星期行不是 part 的可挂类名部分，用 `style()` 常量；
// 星期格 `<th>` 是 ui-sdk 渲染的后代，用 `globalStyle` 锚星期行的类名。
import { globalStyle, style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 悬停档的挡板：禁用（含 `aria-disabled`）时伪类仍会命中。 */
const liveGate = ":not(:disabled):not([aria-disabled='true'])";

/** 日历的 part（root / heading / grid / day）：变体吃 `CalendarDayState`（今日 / 选中 / 外月 / 禁用 / 不可用）。 */
export const calendarRecipe = slotsRecipe({
  slots: ["root", "heading", "grid", "day"],
  base: {
    root: {
      display: "inline-flex",
      flexDirection: "column",
      gap: vars.space["1"],
      minWidth: 0,
      boxSizing: "border-box",
      padding: vars.space["2"],
      border: `0.5px solid ${vars.color.semantic.border.default}`,
      borderRadius: vars.radius.lg,
      background: vars.color.semantic.background.surface,
    },
    heading: {
      flex: 1,
      margin: 0,
      color: vars.color.semantic.content.primary,
      fontSize: vars.typography.fontSize.md,
      lineHeight: vars.typography.lineHeight.lg,
      fontWeight: vars.typography.fontWeight.medium,
      textAlign: "center",
    },
    grid: { width: "100%", borderCollapse: "collapse", tableLayout: "fixed" },
    day: {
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
      },
      "@media": {
        "(hover: hover)": {
          selectors: {
            "&:hover:not([data-disabled]):not([data-unavailable])": {
              background: vars.color.semantic.background.neutral.hover,
            },
          },
        },
      },
    },
  },
  variants: {
    // 今日：business 蓝字 + 500（不是主色：主色字与普通日同色、区分不开；选中档在它后面，选中时以选中档为准）。
    today: {
      true: {
        day: {
          color: vars.color.semantic.content.accent,
          fontWeight: vars.typography.fontWeight.medium,
        },
      },
    },
    // 选中：主色底 + 前景字色；选中格 hover 不跳档。
    selected: {
      true: {
        day: {
          background: vars.color.semantic.background.primary.default,
          color: vars.color.semantic.content.onPrimary,
          fontWeight: vars.typography.fontWeight.medium,
          "@media": {
            "(hover: hover)": {
              selectors: {
                "&:hover": {
                  background: vars.color.semantic.background.primary.default,
                  color: vars.color.semantic.content.onPrimary,
                },
              },
            },
          },
        },
      },
    },
    // 外月（相邻月的日子）：三级字色。
    outside: { true: { day: { color: vars.color.semantic.content.tertiary } } },
    // 禁用 / 不可用：不可点、0.4。
    disabled: { true: { day: { cursor: "default", opacity: vars.opacity.disabled } } },
    unavailable: { true: { day: { cursor: "default", opacity: vars.opacity.disabled } } },
  },
});

/** 头行（上游 `.head`）：上月 / 标题 / 下月一行。 */
export const calendarHeadStyle = style({
  display: "flex",
  alignItems: "center",
  gap: vars.space["1"],
  minWidth: 0,
});

/** 步进按钮（上游 `.step`）：28×28 方按钮、三级字色、`radius.sm`。 */
export const calendarStepStyle = style({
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

/** 星期行（上游 `.weekdays`）：className 落在 `<thead>` 上，星期格 `<th>` 是 ui-sdk 渲染的后代。 */
export const calendarWeekdaysStyle = style({ width: "100%" });

globalStyle(`${calendarWeekdaysStyle} th`, {
  width: "32px",
  paddingBlockEnd: vars.space["1"],
  color: vars.color.semantic.content.tertiary,
  fontSize: vars.typography.fontSize.sm,
  lineHeight: vars.typography.lineHeight.md,
  fontWeight: vars.typography.fontWeight.regular,
  textAlign: "center",
});
