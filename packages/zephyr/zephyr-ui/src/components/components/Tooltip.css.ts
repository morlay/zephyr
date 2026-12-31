// 气泡提示：视觉重写自上游 `ui-primitives` 的 `Tooltip.module.css`（不再 import 上游表，token 换 our semantic）——
// 原 `Tooltip.module.css` 那 9 行定位复位随这次重写一起删除：上游按「left/top 指锚点边中点」给 `[data-side]` /
// `[data-align=end]` 的 `transform` 位移，ui-sdk 写的 left/top 已经是气泡左上角的最终坐标，不写位移就不需要复位。
//
// 上游气泡表面是深色（`tooltip-bg` / `tooltip-label` 两主题同值）；our 浮层表面统一走语义层，所以底色落
// `background.raised`、文字落 `content.primary`，并补一条 0.5px 的 `border.subtle` 让它在页面底上立得住。
// `[data-portal]` / `[data-pinned]` / `[data-has-shortcut]` 那几条变体本包不挂（气泡始终在 top layer、不做钉住、
// 没有快捷键槽），darwin 的 `-webkit-app-region: no-drag` 也在 top layer 上不生效。
//
// variants 吃 ui-sdk `tooltip` 的 content part state `instant`：刚关过另一个气泡时立刻弹出，跳过入场动画。
import { keyframes } from "@vanilla-extract/css";
import { recipe } from "@vanilla-extract/recipes";
import { vars } from "../../theme/tokens.ts";

/** 入场：淡入（上游 `tooltip-in`）。 */
const tooltipIn = keyframes({ from: { opacity: 0 } });

/** 气泡 recipe：ui-sdk `tooltip` 的 `instant` state（true 时跳过入场动画）。 */
export const tooltipRecipe = recipe({
  base: {
    position: "fixed",
    display: "inline-flex",
    alignItems: "safe center",
    gap: vars.space["2"],
    width: "max-content",
    boxSizing: "border-box",
    maxWidth: "min(50vw, calc(100vw - 24px))",
    maxHeight: "calc(100vh - 24px)",
    overflow: "auto",
    paddingBlock: vars.space["1"],
    paddingInline: vars.space["2"],
    border: `0.5px solid ${vars.color.semantic.border.subtle}`,
    borderRadius: vars.radius.sm,
    background: vars.color.semantic.background.raised,
    color: vars.color.semantic.content.primary,
    fontSize: vars.typography.fontSize.md,
    lineHeight: vars.typography.lineHeight.lg,
    whiteSpace: "pre-line",
    overflowWrap: "break-word",
    pointerEvents: "none",
    animation: `${tooltipIn} ${vars.motion.duration.normal} ${vars.motion.ease.standard}`,
    "@media": {
      "(prefers-reduced-motion: reduce)": { animation: "none" },
    },
  },
  variants: {
    instant: { true: { animation: "none" } },
  },
});
