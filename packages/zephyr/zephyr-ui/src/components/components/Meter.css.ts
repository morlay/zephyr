// 量值条：上游 `ui-primitives` 没有同名件，视觉自写（原 `Meter.module.css`）—— 与同批 `Progress.css.ts` 同一档：
// 4px 轨道（`radius.full` 胶囊配 `corner-shape: round`、`background.raised` 底）、主色（黑 / 白）指示条（宽度由 ui-sdk 的
// 内联样式给），标题 13/20/500 主字色、数值 13/20 三级字色等宽数字。
//
// 多 part → `slotsRecipe`：slots 取 ui-sdk `meter` 的 part 名（root / label / value / track / indicator）；
// 标题行外壳（`head`）不是 ui-sdk 的 slot，用 `style()` 常量。没有变体（读数变化由指示条的宽度表达，ui-sdk 写内联
// 宽度），因此不挂在 recipe 的 variants 上。
import { style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 标题行外壳（上游 `.head`）：两端对齐、8px 缝。 */
export const meterHeadStyle = style({
  display: "flex",
  alignItems: "baseline",
  justifyContent: "space-between",
  gap: vars.space["2"],
  minWidth: 0,
});

/** 量值条的 part（上游 `.root` / `.label` / `.value` / `.track` / `.indicator`）：slots = ui-sdk `meter` 的 part 名。 */
export const meterRecipe = slotsRecipe({
  slots: ["root", "label", "value", "track", "indicator"],
  base: {
    root: {
      display: "flex",
      flexDirection: "column",
      // 上游 6px 缝按 our 4px 刻度取整到 8（等距取大）。
      gap: vars.space["2"],
      minWidth: 0,
    },
    label: {
      minWidth: 0,
      color: vars.color.semantic.content.primary,
      fontSize: vars.typography.fontSize.md,
      lineHeight: vars.typography.lineHeight.lg,
      fontWeight: vars.typography.fontWeight.medium,
    },
    value: {
      flex: "none",
      color: vars.color.semantic.content.tertiary,
      fontSize: vars.typography.fontSize.md,
      lineHeight: vars.typography.lineHeight.lg,
      fontVariantNumeric: "tabular-nums",
    },
    track: {
      position: "relative",
      overflow: "hidden",
      height: "4px",
      borderRadius: vars.radius.full,
      cornerShape: "round",
      background: vars.color.semantic.background.raised,
    },
    indicator: {
      height: "100%",
      borderRadius: vars.radius.full,
      cornerShape: "round",
      background: vars.color.semantic.background.primary.default,
      transition: `width ${vars.motion.duration.fast} ${vars.motion.ease.standard}`,
      "@media": {
        "(prefers-reduced-motion: reduce)": { transition: "none" },
      },
    },
  },
});
