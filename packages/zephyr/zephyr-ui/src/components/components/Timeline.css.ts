// 时间线：ui-sdk `timeline` 的多 part 样式（slots = root / item / marker / connector / time / title / description）——
// 视觉自写（原 `Timeline.module.css`）：圆点照上游 `StateDot.module.css` 的 10px 座位内 8px 圆点（`radius.full`
// 配 `corner-shape: round`），连接线 0.5px 的 `border.default`，文字档照本包 `ListRow`（标题 14/24/500、
// 描述 13/20 三级字色、时间 12/18 三级字色等宽数字）。最后一项收掉连接线走 `&[data-last]`（ui-sdk 落的属性）。
// 变体吃 ui-sdk `timeline` 的 item part state `status`（圆点的完成 / 当前档；缺省是「未到」的 `border.default`）。
import { style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 时间线的 part：变体 `status` 吃 ui-sdk `timeline` 的 item part state。 */
export const timelineRecipe = slotsRecipe({
  slots: ["root", "item", "marker", "connector", "time", "title", "description"],
  base: {
    root: {
      display: "flex",
      flexDirection: "column",
      gap: 0,
      minWidth: 0,
      margin: 0,
      padding: 0,
      listStyle: "none",
    },
    item: {
      position: "relative",
      display: "grid",
      gridTemplateColumns: "20px minmax(0, 1fr)",
      columnGap: vars.space["2"],
      minWidth: 0,
      paddingBlockEnd: vars.space["4"],
      selectors: { "&[data-last]": { paddingBlockEnd: 0 } },
    },
    marker: {
      gridColumn: 1,
      gridRow: 1,
      justifySelf: "center",
      alignSelf: "start",
      boxSizing: "border-box",
      width: "8px",
      height: "8px",
      // 8px 圆点对齐 20px 首行：7px 是布局尺寸（不取整）。
      marginBlockStart: "7px",
      borderRadius: vars.radius.full,
      cornerShape: "round",
      background: vars.color.semantic.border.default,
    },
    connector: {
      position: "absolute",
      insetBlock: "18px 0",
      insetInlineStart: "9.5px",
      width: "1px",
      background: vars.color.semantic.border.default,
      selectors: { "&[data-last]": { display: "none" } },
    },
    time: {
      color: vars.color.semantic.content.tertiary,
      fontSize: vars.typography.fontSize.sm,
      lineHeight: vars.typography.lineHeight.md,
      fontVariantNumeric: "tabular-nums",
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
  },
  variants: {
    status: {
      // 已完成：成功色圆点（上游 `data-complete`）。
      complete: { marker: { background: vars.color.semantic.background.success.default } },
      // 未到：圆点保持 `border.default`（上游 `data-upcoming` 没有额外规则），列出来是为让变体覆盖 state 的全部取值。
      upcoming: {},
      // 当前：主色（黑 / 白）圆点、比别的大一圈（上游 `data-current`）。
      current: {
        marker: {
          width: "10px",
          height: "10px",
          marginBlockStart: "6px",
          background: vars.color.semantic.background.primary.default,
        },
      },
    },
  },
});

/** 文字列（时间 / 标题 / 描述）：第二格、列排、2px 的缝用布局尺寸（不取整）。 */
export const timelineBodyStyle = style({
  gridColumn: 2,
  gridRow: 1,
  display: "flex",
  flexDirection: "column",
  rowGap: "2px",
  minWidth: 0,
});
