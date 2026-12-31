// 瀑布图：视觉自写（上游 `ui-primitives` 没有同名件）—— 行照本包 Tree 的行档（28px 起高、`radius.sm`），
// 条是 4px 胶囊（`radius.full` 配 `corner-shape: round`、主色），时间轴刻度照本包 Timeline 的时间行
// （12/18 三级字色等宽数字），列分隔线照本包 Separator 的 0.5px `border.default`。
//
// 几何归 ui-sdk：每行内联写 `--waterfall-start` / `--waterfall-size`（条在轴上的位置与长度）、`--waterfall-level`
// （层级）与 `--waterfall-tick`（刻度位置）—— 本表只读这些运行时变量（白名单登记在 `style-adaptation` 判据）。
//
// 多 part → `slotsRecipe`：slots 取 ui-sdk `waterfall` 的 part 名（root / header-row / axis / row / row-header /
// indicator / bar）；变体吃 `WaterfallRowState` 的 part state：`selected`（行）/ `expanded`（展开箭头旋转）。
import { globalStyle, style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 瀑布图的 part：变体 `selected` / `expanded` 吃 ui-sdk `waterfall` 的行 part state。 */
export const waterfallRecipe = slotsRecipe({
  slots: ["root", "header-row", "axis", "row", "row-header", "indicator", "bar"],
  base: {
    root: { display: "flex", flexDirection: "column", gap: 0, minWidth: 0 },
    "header-row": {
      display: "grid",
      gridTemplateColumns: "160px minmax(0, 1fr)",
      alignItems: "end",
      gap: vars.space["2"],
      paddingBlockEnd: vars.space["1"],
      borderBlockEnd: `0.5px solid ${vars.color.semantic.border.default}`,
    },
    axis: { position: "relative", height: "16px", marginBlockStart: "2px" },
    row: {
      display: "grid",
      gridTemplateColumns: "160px minmax(0, 1fr)",
      alignItems: "center",
      gap: vars.space["2"],
      boxSizing: "border-box",
      minHeight: "28px",
      borderRadius: vars.radius.sm,
      selectors: {
        "&:focus-visible": {
          outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
          outlineOffset: "-2px",
        },
      },
      "@media": {
        "(hover: hover)": {
          selectors: { "&:hover": { background: vars.color.semantic.background.neutral.hover } },
        },
      },
    },
    // 缩进读 ui-sdk 写的层级变量（`--waterfall-level` 从 1 起）；12px 是布局尺寸（不是间距刻度）。
    "row-header": {
      display: "flex",
      alignItems: "center",
      gap: vars.space["1"],
      minWidth: 0,
      paddingInlineStart: "calc((var(--waterfall-level, 1) - 1) * 12px)",
      color: vars.color.semantic.content.primary,
      fontSize: vars.typography.fontSize.md,
      lineHeight: vars.typography.lineHeight.lg,
    },
    indicator: {
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      flex: "none",
      width: "16px",
      height: "16px",
      color: vars.color.semantic.content.tertiary,
    },
    // 条：位置与长度读 ui-sdk 写的 `--waterfall-start` / `--waterfall-size`（内联 style 的数据）。
    bar: {
      position: "relative",
      minWidth: 0,
      height: "24px",
      selectors: {
        "&::before": {
          content: '""',
          position: "absolute",
          insetBlock: "10px",
          insetInlineStart: "var(--waterfall-start)",
          width: "var(--waterfall-size)",
          borderRadius: vars.radius.full,
          cornerShape: "round",
          // 条是主色（黑 / 白），不是 business 蓝。
          background: vars.color.semantic.background.primary.default,
        },
      },
    },
  },
  variants: {
    // 选中的行铺 hover 底（上游 `data-selected` 那条）。
    selected: { true: { row: { background: vars.color.semantic.background.neutral.hover } } },
    // 展开的分支：箭头转 90°。
    expanded: { true: { indicator: { transform: "rotate(90deg)" } } },
  },
});

/** 列头（上游 `.nameHeader` / `.timelineHeader`）：三级字色小字（两个列头各自的静态外观）。 */
export const waterfallNameHeaderStyle = style({
  minWidth: 0,
  color: vars.color.semantic.content.tertiary,
  fontSize: vars.typography.fontSize.sm,
  lineHeight: vars.typography.lineHeight.md,
});

/** 时间轴列头（上游 `.timelineHeader`）：只保底宽度。 */
export const waterfallTimelineHeaderStyle = style({ minWidth: 0 });

/** 时间轴列头的文字（上游 `.timelineLabel`）：12/18 三级字色。 */
export const waterfallTimelineLabelStyle = style({
  display: "block",
  color: vars.color.semantic.content.tertiary,
  fontSize: vars.typography.fontSize.sm,
  lineHeight: vars.typography.lineHeight.md,
});

/** 叶子行的 16px 占位：让叶子行文字与分支行对齐（上游 `.spacer`）。 */
export const waterfallSpacerStyle = style({ flex: "none", width: "16px", height: "16px" });

/** 行上的文字（上游 `.rowLabel`）：吃满剩余宽度、单行截断。 */
export const waterfallRowLabelStyle = style({
  flex: 1,
  minWidth: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});

// 时间轴刻度是 ui-sdk 渲染的后代（落 `data-slot="waterfall-tick"`），位置读它写的 `--waterfall-tick`。
globalStyle('[data-slot="waterfall-tick"]', {
  position: "absolute",
  insetBlockStart: 0,
  insetInlineStart: "var(--waterfall-tick)",
  transform: "translateX(-50%)",
  color: vars.color.semantic.content.tertiary,
  fontSize: vars.typography.fontSize.xs,
  lineHeight: vars.typography.lineHeight.xs,
  fontVariantNumeric: "tabular-nums",
  whiteSpace: "nowrap",
});
