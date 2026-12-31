// 抽屉：视觉自写（上游 `ui-primitives` 没有同名件）—— 遮罩与卡片照上游 `Modal.module.css` 的 `.mask` / `.dialog`
// （遮罩铺 `background.overlay`、卡片 `background.raised` + `shadow.xl`、`radius.xl` 圆角），标题 / 描述照它的
// 16/24/500 与 14/22 档。
//
// 上游遮罩的 `--dsw-mask-blur` 值是 `none`：our 遮罩只铺 `background.overlay`，不写 `backdropFilter`
// （`backdropFilter` 只有 `surface.css.ts` 一份）。
//
// 多 part → `slotsRecipe`：slots 取 ui-sdk `drawer` 的 part 名（trigger / backdrop / content / title / description /
// close）；变体 `side` 吃 `DrawerContentState.side`（物理边 —— 卡片占满那条边的长度，只有开口的那条边是圆角）。
// 位置与 translate 归 ui-sdk（卡片在它的全屏视口里）。
import { style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 抽屉的 part：变体 `side` 吃 ui-sdk `drawer` 的 content part state（物理边）。 */
export const drawerRecipe = slotsRecipe({
  slots: ["trigger", "backdrop", "content", "title", "description", "close"],
  base: {
    trigger: {
      display: "inline-flex",
      alignItems: "center",
      gap: vars.space["2"],
      boxSizing: "border-box",
      height: "32px",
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
        "&[data-disabled]": { cursor: "not-allowed", opacity: vars.opacity.disabled },
        "&:focus-visible": {
          outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
          outlineOffset: vars.focusRing.offset,
        },
      },
      "@media": {
        "(hover: hover)": {
          selectors: {
            "&:hover:not([data-disabled])": {
              background: vars.color.semantic.background.neutral.hover,
            },
          },
        },
      },
    },
    backdrop: {
      position: "fixed",
      inset: 0,
      background: vars.color.semantic.background.overlay,
    },
    content: {
      boxSizing: "border-box",
      display: "flex",
      flexDirection: "column",
      gap: vars.space["2"],
      // 上游 22 / 24 / 20 内距取整到 our 刻度（等距取大）：上 24、左右 24、下 20。
      paddingBlockStart: vars.space["6"],
      paddingBlockEnd: vars.space["5"],
      paddingInline: vars.space["6"],
      border: 0,
      background: vars.color.semantic.background.raised,
      boxShadow: vars.shadow.xl,
      color: vars.color.semantic.content.primary,
      selectors: {
        // 卡片是焦点陷阱的入口，浏览器环不叠在这张卡上（上游 `.content:focus`）。
        "&:focus": { outline: "none" },
      },
    },
    title: {
      margin: 0,
      color: vars.color.semantic.content.primary,
      fontSize: vars.typography.fontSize.xl,
      lineHeight: vars.typography.lineHeight.xl,
      fontWeight: vars.typography.fontWeight.medium,
    },
    description: {
      margin: 0,
      color: vars.color.semantic.content.secondary,
      fontSize: vars.typography.fontSize.lg,
      lineHeight: vars.typography.lineHeight.xl,
    },
    close: {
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
          outlineOffset: "-2px",
        },
      },
      "@media": {
        "(hover: hover)": {
          selectors: {
            "&:hover:not([aria-disabled='true'])": {
              background: vars.color.semantic.background.neutral.hover,
            },
          },
        },
      },
    },
  },
  variants: {
    // 尺寸与圆角按边给：卡片占满那条边的长度，只有开口的那条边是圆角（`radius.xl`）。
    side: {
      right: {
        content: {
          width: "min(360px, 100vw)",
          height: "100dvh",
          borderTopLeftRadius: vars.radius.xl,
          borderBottomLeftRadius: vars.radius.xl,
        },
      },
      left: {
        content: {
          width: "min(360px, 100vw)",
          height: "100dvh",
          borderTopRightRadius: vars.radius.xl,
          borderBottomRightRadius: vars.radius.xl,
        },
      },
      bottom: {
        content: {
          width: "100vw",
          maxHeight: "min(420px, 100dvh)",
          borderTopLeftRadius: vars.radius.xl,
          borderTopRightRadius: vars.radius.xl,
        },
      },
      top: {
        content: {
          width: "100vw",
          maxHeight: "min(420px, 100dvh)",
          borderBottomLeftRadius: vars.radius.xl,
          borderBottomRightRadius: vars.radius.xl,
        },
      },
    },
  },
});

/** 抽屉正文（上游 `.body`）：吃满剩余高度、可滚（不是 ui-sdk 的 slot）。 */
export const drawerBodyStyle = style({
  flex: "1 1 auto",
  minHeight: 0,
  marginBlockStart: vars.space["2"],
  overflowY: "auto",
  color: vars.color.semantic.content.secondary,
  fontSize: vars.typography.fontSize.md,
  lineHeight: vars.typography.lineHeight.lg,
});

/** 动作行（上游 `.actions`）：右对齐、8px 缝。 */
export const drawerActionsStyle = style({
  display: "flex",
  alignItems: "center",
  justifyContent: "flex-end",
  gap: vars.space["2"],
  marginBlockStart: vars.space["2"],
});
