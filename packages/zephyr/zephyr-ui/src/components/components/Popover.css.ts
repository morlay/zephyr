// 弹出卡片：视觉自写（上游 `ui-primitives` 没有同名件）—— 浮层材质复用 `surface.css.ts` 的 `surfaceRecipe` /
// `surfaceMaterialStyle`（与 Menu / Select 同一份，本文件不写材质，也不写 backdropFilter）；内距与文字档照上游
// `Modal.module.css` 的 `.title` / `.description`（12 16 内距、14/22/500 标题、13/20 三级字色描述）；触发按钮外壳照
// 上游 `Input.module.css` 的 `.wrap`（32px 高、0.5px 描边、radius.md、surface 底）。
//
// 多 part → `slotsRecipe`：slots 取 ui-sdk `popover` 的 part 名（trigger / content / title / description / close），
// 变体吃 ui-sdk `popover` 的 part state：`disabled`（拒绝打开，trigger）、`open`（展开时描边换聚焦蓝 `border.accent`，trigger）。
// 正文（上游 `.body`）不是 ui-sdk 的 slot，用 `style()` 常量。展开态 / 禁用态由 TSX 的 `className={(state) => …}` 落。
import { style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 悬停档的挡板：禁用（含 focusableWhenDisabled 的 `aria-disabled`）时伪类仍会命中。 */
const liveGate = ":not(:disabled):not([aria-disabled='true'])";

/** 触发按钮与卡片的 part：变体 `disabled` / `open` 吃 ui-sdk `popover` 的 part state。 */
export const popoverRecipe = slotsRecipe({
  slots: ["trigger", "content", "title", "description", "close"],
  base: {
    trigger: {
      display: "inline-flex",
      alignItems: "center",
      gap: vars.space["2"],
      height: "32px",
      minWidth: 0,
      boxSizing: "border-box",
      paddingBlock: 0,
      paddingInline: vars.space["3"],
      border: `0.5px solid ${vars.color.semantic.border.strong}`,
      borderRadius: vars.radius.md,
      background: vars.color.semantic.background.surface,
      color: vars.color.semantic.content.primary,
      font: "inherit",
      fontSize: vars.typography.fontSize.lg,
      lineHeight: vars.typography.lineHeight.xl,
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
    },
    // 卡片：内距 12 16、`shadow.xl`（上游 elevation-prominent）；圆角与材质层由 `surfaceRecipe` 给。
    content: {
      position: "fixed",
      display: "flex",
      flexDirection: "column",
      gap: vars.space["1"],
      boxSizing: "border-box",
      width: "max-content",
      minWidth: "200px",
      maxWidth: "min(320px, calc(100vw - 24px))",
      paddingBlock: vars.space["3"],
      paddingInline: vars.space["4"],
      border: 0,
      boxShadow: vars.shadow.xl,
    },
    title: {
      margin: 0,
      paddingInlineEnd: vars.space["5"],
      color: vars.color.semantic.content.primary,
      fontSize: vars.typography.fontSize.lg,
      lineHeight: vars.typography.lineHeight.xl,
      fontWeight: vars.typography.fontWeight.medium,
    },
    description: {
      margin: 0,
      paddingInlineEnd: vars.space["5"],
      color: vars.color.semantic.content.tertiary,
      fontSize: vars.typography.fontSize.md,
      lineHeight: vars.typography.lineHeight.lg,
    },
    close: {
      position: "absolute",
      insetBlockStart: vars.space["2"],
      insetInlineEnd: vars.space["2"],
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      width: "24px",
      height: "24px",
      padding: 0,
      border: 0,
      borderRadius: vars.radius.sm,
      background: "transparent",
      color: vars.color.semantic.content.secondary,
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
            "&:hover:not(:disabled)": {
              background: vars.color.semantic.background.neutral.hover,
              color: vars.color.semantic.content.primary,
            },
          },
        },
      },
    },
  },
  variants: {
    // 拒绝打开：ui-sdk 落 `aria-disabled` / 原生 disabled，同一档视觉。
    disabled: {
      true: { trigger: { cursor: "not-allowed", opacity: vars.opacity.disabled } },
    },
    // 展开时描边换聚焦蓝 `border.accent`（与 Select 的触发按钮同值；上游 Input 聚焦档同值，不是主色）。
    open: { true: { trigger: { borderColor: vars.color.semantic.border.accent } } },
  },
});

/** 正文（上游 `.body`）：13/20 二级字色（不是 ui-sdk 的 slot，用常量）。 */
export const popoverBodyStyle = style({
  minWidth: 0,
  color: vars.color.semantic.content.secondary,
  fontSize: vars.typography.fontSize.md,
  lineHeight: vars.typography.lineHeight.lg,
});
