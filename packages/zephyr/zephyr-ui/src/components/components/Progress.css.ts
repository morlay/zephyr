// 进度条：上游 `ui-primitives` 没有同名件，视觉自写（原 `Progress.module.css`）—— 4px 轨道（`radius.full` 胶囊配
// `corner-shape: round`、`background.raised` 底）、主色（黑 / 白）指示条（宽度由 ui-sdk 的内联样式给），标题 13/20/500 主字色、
// 数值 13/20 三级字色等宽数字。
//
// 多 part → `slotsRecipe`：slots 取 ui-sdk `progress` 的 part 名（root / label / value / track / indicator）；
// 标题行外壳（`head`）不是 ui-sdk 的 slot，用 `style()` 常量。
//
// 不定态：ui-sdk 把 `data-indeterminate` 落到根 / 轨道 / 指示条上（`ProgressState.status === "indeterminate"`），
// 那时指示条没有内联宽度 —— `status` 变体（吃 ui-sdk `progress` 的 part state 字段）给一段来回扫的宽度；
// `prefers-reduced-motion` 下停住。循环周期 1.2s 与 ease-in-out 落字面量（循环周期不是过渡时长，与 our motion 档
// 120/160/240ms 不同量级）。
import { keyframes, style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 不定态的来回扫（上游 `progress-sweep`）：指示条从轨道左外侧扫到右外侧。 */
const progressSweep = keyframes({
  from: { transform: "translateX(-100%)" },
  to: { transform: "translateX(300%)" },
});

/** 标题行外壳（上游 `.head`）：两端对齐、8px 缝。 */
export const progressHeadStyle = style({
  display: "flex",
  alignItems: "baseline",
  justifyContent: "space-between",
  gap: vars.space["2"],
  minWidth: 0,
});

/** 进度条的 part（上游 `.root` / `.label` / `.value` / `.track` / `.indicator`）：slots = ui-sdk `progress` 的 part 名。 */
export const progressRecipe = slotsRecipe({
  slots: ["root", "label", "value", "track", "indicator"],
  base: {
    root: {
      display: "flex",
      flexDirection: "column",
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
  variants: {
    // `status` 是 ui-sdk `progress` 的 part state 字段（值域 indeterminate / progressing / complete）：
    // 只有不定态换视觉，另外两档保持 base（recipe 的选项写全，TSX 才能直接把 `state.status` 传进来）。
    status: {
      progressing: {},
      complete: {},
      // 不定态：指示条没有内联宽度，给一段 33% 宽、来回扫的扫光。
      indeterminate: {
        indicator: {
          width: "33%",
          transition: "none",
          animation: `${progressSweep} 1.2s ease-in-out infinite`,
          "@media": {
            "(prefers-reduced-motion: reduce)": { animation: "none" },
          },
        },
      },
    },
  },
});
