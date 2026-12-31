// 分段控件：视觉重写自上游 `ui-primitives` 的 `SegmentedControl.module.css`（不再 import 上游表，token 换 our
// semantic）—— 原 `SegmentedControl.extra.module.css` 的 aria-checked / aria-disabled 差异换成 recipe 的 state 变体。
//
// 指示器不再用上游那条「段数 × 选中下标」的算式（TSX 也不再往 root 上写 `--dsh-segment-count` / `-index`）：
// ui-sdk 的 indicator part 自己量完写六个像素变量 `--segmented-control-indicator-{left,right,top,bottom,width,height}`，
// 这里读其中四个把盒子摆出来并给出过渡。
//
// variants 吃 ui-sdk `segmented-control` 的 item part state：`checked`（选中的段换主字色，上游 `aria-selected` 改
// `aria-checked`）与 `disabled`（禁用档：组禁用时只落 `aria-disabled`，state 覆盖两种落点）；悬停档在
// `@media (hover: hover)` 的 selectors 里给，挡板排掉禁用与 `aria-disabled`（上游 extra 那两条 hover 收回随之删除）。
import { style } from "@vanilla-extract/css";
import { recipe } from "@vanilla-extract/recipes";
import { vars } from "../../theme/tokens.ts";

/** 轨道（上游 `.control`）：4px 内距、等宽列、2px 列缝（缝小于 our 最小刻度，用列内距的布局尺寸）。 */
export const segmentControlStyle = style({
  position: "relative",
  display: "inline-grid",
  gridAutoFlow: "column",
  gridAutoColumns: "1fr",
  columnGap: "2px",
  padding: vars.space["1"],
  borderRadius: vars.radius.md,
  background: vars.color.semantic.background.neutral.hover,
});

/** 指示器（上游 `.indicator`）：位置与宽高读 ui-sdk 量完写进元素的像素变量（未量到时落在左上的 4px 内距）。 */
export const segmentIndicatorStyle = style({
  position: "absolute",
  top: "var(--segmented-control-indicator-top, 4px)",
  left: "var(--segmented-control-indicator-left, 4px)",
  width: "var(--segmented-control-indicator-width, 0px)",
  height: "var(--segmented-control-indicator-height, 0px)",
  border: 0,
  borderRadius: vars.radius.sm,
  background: vars.color.semantic.background.surface,
  boxShadow: vars.shadow.md,
  transition: `top ${vars.motion.duration.normal} ${vars.motion.ease.standard}, left ${vars.motion.duration.normal} ${vars.motion.ease.standard}, width ${vars.motion.duration.normal} ${vars.motion.ease.standard}, height ${vars.motion.duration.normal} ${vars.motion.ease.standard}`,
  pointerEvents: "none",
  "@media": {
    "(prefers-reduced-motion: reduce)": { transition: "none" },
  },
});

/** 段 recipe（上游 `.tab`）：ui-sdk `segmented-control` 的 `item` part state `checked` / `disabled`。 */
export const segmentItemRecipe = recipe({
  base: {
    boxSizing: "border-box",
    position: "relative",
    // 指示器是绝对定位的兄弟，段压在它上面（不是浮层层叠档位）。
    zIndex: 1,
    height: "28px",
    paddingBlock: 0,
    paddingInline: vars.space["4"],
    border: 0,
    borderRadius: vars.radius.sm,
    background: "transparent",
    color: vars.color.semantic.content.secondary,
    font: "inherit",
    fontSize: vars.typography.fontSize.md,
    lineHeight: vars.typography.lineHeight.lg,
    fontWeight: vars.typography.fontWeight.medium,
    whiteSpace: "nowrap",
    cursor: "pointer",
    transition: `color ${vars.motion.duration.fast} ${vars.motion.ease.standard}`,
    selectors: {
      "&:focus-visible": {
        outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
        outlineOffset: "-2px",
      },
    },
    "@media": {
      "(hover: hover)": {
        selectors: {
          "&:hover:not(:disabled):not([aria-disabled='true'])": {
            color: vars.color.semantic.content.primary,
          },
        },
      },
      "(prefers-reduced-motion: reduce)": { transition: "none" },
    },
  },
  variants: {
    checked: { true: { color: vars.color.semantic.content.primary } },
    disabled: { true: { cursor: "default", opacity: vars.opacity.disabled } },
  },
});
