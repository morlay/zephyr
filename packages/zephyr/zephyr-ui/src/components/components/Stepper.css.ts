// 步骤条：视觉自写（上游 `ui-primitives` 没有同名件）—— 序号圈是 24px 圆（`radius.full` 配 `corner-shape: round`；
// 当前步主色（黑 / 白）底 + 主色上的前景、已完成主色描边与主字色、未到三级字色），连接线照本包 Separator 的 0.5px `border.default`，
// 标题 / 说明照本包 ListRow 的 14/24/500 与 13/20 三级字色，上一步 / 下一步照 `Button.css.ts` 的 sm / primary 档。
//
// 多 part → `slotsRecipe`：slots 取 ui-sdk `stepper` 的 part 名（root / list / item / trigger / indicator / separator /
// title / description / panel / previous / next）；变体吃 part state：`orientation`（排版方向）、`status`
// （complete / current / upcoming：圈、连接线、标题）、`disabled`（触发器 / 两个按钮）。
import { globalStyle, style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 悬停档的挡板：禁用（含 focusableWhenDisabled 的 `aria-disabled`）时伪类仍会命中。 */
const liveGate = ":not(:disabled):not([aria-disabled='true'])";

/** 上一步 / 下一步共用的按钮底（28px 幽灵按钮）。 */
const stepButtonBase = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  boxSizing: "border-box",
  height: "28px",
  paddingBlock: 0,
  // 10px 取整到 our 刻度 12（等距取大）。
  paddingInline: vars.space["3"],
  border: 0,
  borderRadius: vars.radius.sm,
  background: "transparent",
  color: vars.color.semantic.content.primary,
  font: "inherit",
  fontSize: vars.typography.fontSize.sm,
  lineHeight: vars.typography.lineHeight.md,
  cursor: "pointer",
  selectors: {
    "&:focus-visible": {
      outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
      outlineOffset: vars.focusRing.offset,
    },
  },
  "@media": {
    "(hover: hover)": {
      selectors: {
        [`&:hover${liveGate}`]: { background: vars.color.semantic.background.neutral.hover },
      },
    },
  },
} as const;

/** 步骤条的 part：变体 `orientation` / `status` / `disabled` 吃 ui-sdk `stepper` 的 part state。 */
export const stepperRecipe = slotsRecipe({
  slots: [
    "root",
    "list",
    "item",
    "trigger",
    "indicator",
    "separator",
    "title",
    "description",
    "panel",
    "previous",
    "next",
  ],
  base: {
    root: { display: "flex", flexDirection: "column", gap: vars.space["3"], minWidth: 0 },
    list: {
      display: "flex",
      alignItems: "center",
      gap: vars.space["2"],
      margin: 0,
      padding: 0,
      listStyle: "none",
    },
    item: {
      display: "flex",
      alignItems: "center",
      gap: vars.space["2"],
      flex: "1 1 auto",
      minWidth: 0,
      selectors: { "&:last-child": { flex: "none" } },
    },
    trigger: {
      display: "inline-flex",
      alignItems: "center",
      gap: vars.space["2"],
      flex: "none",
      minWidth: 0,
      // 2px 内距小于 our 最小刻度，用布局尺寸摆出来。
      paddingBlock: "2px",
      paddingInline: "2px",
      border: 0,
      borderRadius: vars.radius.md,
      background: "transparent",
      color: "inherit",
      font: "inherit",
      textAlign: "left",
      cursor: "pointer",
      selectors: {
        "&:focus-visible": {
          outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
          outlineOffset: vars.focusRing.offset,
        },
      },
    },
    indicator: {
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      flex: "none",
      boxSizing: "border-box",
      width: "24px",
      height: "24px",
      border: `0.5px solid ${vars.color.semantic.border.strong}`,
      borderRadius: vars.radius.full,
      cornerShape: "round",
      background: vars.color.semantic.background.surface,
      color: vars.color.semantic.content.secondary,
      fontSize: vars.typography.fontSize.sm,
      lineHeight: vars.typography.lineHeight.md,
      fontWeight: vars.typography.fontWeight.medium,
      fontVariantNumeric: "tabular-nums",
    },
    // 连接线：横向时是一条横线吃掉剩余宽度，竖排时是 16px 竖线（`orientation` 变体）。
    separator: {
      flex: "1 1 auto",
      minWidth: "16px",
      height: "0.5px",
      background: vars.color.semantic.border.default,
    },
    title: {
      minWidth: 0,
      color: vars.color.semantic.content.primary,
      fontSize: vars.typography.fontSize.lg,
      lineHeight: vars.typography.lineHeight.xl,
      fontWeight: vars.typography.fontWeight.medium,
    },
    description: {
      minWidth: 0,
      color: vars.color.semantic.content.tertiary,
      fontSize: vars.typography.fontSize.md,
      lineHeight: vars.typography.lineHeight.lg,
    },
    panel: {
      minWidth: 0,
      color: vars.color.semantic.content.secondary,
      fontSize: vars.typography.fontSize.md,
      lineHeight: vars.typography.lineHeight.lg,
      selectors: {
        "&:focus-visible": {
          outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
          outlineOffset: vars.focusRing.offset,
        },
      },
    },
    previous: stepButtonBase,
    // 下一步是主色按钮（上游 Button 的 .primary 档 = button-primary-fill / hover）；禁用时主色 hover 不跳档（挡板挡掉）。
    next: {
      ...stepButtonBase,
      background: vars.color.semantic.background.primary.default,
      color: vars.color.semantic.content.onPrimary,
      "@media": {
        "(hover: hover)": {
          selectors: {
            [`&:hover${liveGate}`]: { background: vars.color.semantic.background.primary.hover },
          },
        },
      },
    },
  },
  variants: {
    // 排版方向：竖排时列表一列、连接线换 16px 竖线。
    orientation: {
      horizontal: {},
      vertical: {
        list: { flexDirection: "column", alignItems: "stretch" },
        separator: {
          flex: "none",
          width: "0.5px",
          height: "16px",
          minWidth: 0,
          // 13px 左缝与 24px 圈的视觉中线对齐（布局尺寸，不是间距刻度）。
          marginInlineStart: "13px",
          alignSelf: "flex-start",
        },
      },
    },
    // 一步的进度：完成 / 当前 / 未到。
    status: {
      complete: {
        indicator: {
          // 已完成：主色描边 + 主字色（与当前步同一主色相，只差实底与描边）。
          borderColor: vars.color.semantic.background.primary.default,
          color: vars.color.semantic.content.primary,
        },
        separator: { background: vars.color.semantic.content.primary },
      },
      current: {
        indicator: {
          borderColor: vars.color.semantic.background.primary.default,
          background: vars.color.semantic.background.primary.default,
          color: vars.color.semantic.content.onPrimary,
        },
      },
      upcoming: { title: { color: vars.color.semantic.content.tertiary } },
    },
    disabled: {
      true: {
        trigger: { cursor: "not-allowed", opacity: vars.opacity.disabled },
        title: { color: vars.color.semantic.content.tertiary },
        previous: { cursor: "not-allowed", opacity: vars.opacity.disabled },
        next: { cursor: "not-allowed", opacity: vars.opacity.disabled },
      },
    },
  },
});

/** 行内文字列（上游 `.copy`）：一列、标题与说明（不是 ui-sdk 的 slot）。 */
export const stepperCopyStyle = style({ display: "flex", flexDirection: "column", minWidth: 0 });

/** 动作行（上游 `.actions`）：两个按钮右对齐（不是 ui-sdk 的 slot）。 */
export const stepperActionsStyle = style({
  display: "flex",
  alignItems: "center",
  justifyContent: "flex-end",
  gap: vars.space["2"],
});

// 悬停步骤时标题换主字色（后代规则，锚 ui-sdk 落的 data-slot）。
globalStyle(
  '[data-slot="stepper-trigger"]:not([data-disabled]):hover [data-slot="stepper-title"]',
  {
    "@media": { "(hover: hover)": { color: vars.color.semantic.content.primary } },
  },
);
