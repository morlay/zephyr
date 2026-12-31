// 警示对话框：视觉自写（上游 `ui-primitives` 没有同名件）—— 遮罩与卡片照上游 `Modal.module.css` 的 `.mask` /
// `.dialog`（遮罩铺 `background.overlay`、卡片 `background.raised` + `shadow.xl`、`radius.xl` 圆角、16/24/500 标题、
// 14/24 描述），两个回答照 `Button.css.ts` 的 `sm` / `primary` 与 `tone=danger`。
//
// 上游遮罩的 `--dsw-mask-blur` 值是 `none`：our 遮罩只铺 `background.overlay`，不写 `backdropFilter`
// （`backdropFilter` 只有 `surface.css.ts` 一份）。卡片是 popover，居中照 `Modal.css.ts` 的 `modalCardRecipe`
// （`position: fixed` + `inset: 0` + `margin: auto`）。
//
// ui-sdk `dialog` 的 part slots 里只有 `viewport`（卡片 / 遮罩没有可挂类名的 part 名），所以这一份用 `recipe` +
// `style()` 常量：卡片 recipe 吃 ui-sdk `dialog` 的 `open` part state（退场期淡到透明），确认按钮 recipe 吃设计变体
// `tone`（danger 把主色填色换成错误色，上游 `.danger .confirm` 的变量重绑已消除）。
import { style } from "@vanilla-extract/css";
import { recipe } from "@vanilla-extract/recipes";
import { vars } from "../../theme/tokens.ts";

/** 卡片 recipe（上游 `.content`）：ui-sdk `dialog` 的 content part state `open`（退场期淡到透明）。 */
export const alertDialogContentRecipe = recipe({
  base: {
    position: "fixed",
    inset: 0,
    boxSizing: "border-box",
    display: "flex",
    flexDirection: "column",
    gap: vars.space["2"],
    width: "min(380px, calc(100vw - 48px))",
    height: "fit-content",
    maxHeight: "calc(100dvh - 48px)",
    margin: "auto",
    // 上游 22 / 24 / 20 内距取整到 our 刻度（等距取大）：上 24、左右 24、20 下。
    paddingBlockStart: vars.space["6"],
    paddingBlockEnd: vars.space["5"],
    paddingInline: vars.space["6"],
    overflow: "hidden",
    border: 0,
    borderRadius: vars.radius.xl,
    background: vars.color.semantic.background.raised,
    boxShadow: vars.shadow.xl,
    color: vars.color.semantic.content.primary,
    transition: `opacity ${vars.motion.duration.fast} ${vars.motion.ease.standard}`,
    selectors: {
      // 卡片是焦点陷阱的入口，浏览器环不叠在这张卡上（上游 `.content:focus`）。
      "&:focus": { outline: "none" },
    },
    "@media": { "(prefers-reduced-motion: reduce)": { transition: "none" } },
  },
  variants: {
    open: { true: {}, false: { opacity: 0, pointerEvents: "none" } },
  },
});

/** 确认按钮 recipe（上游 `.confirm`）：设计变体 `tone` —— danger 把主色填色换成错误色。 */
export const alertDialogConfirmRecipe = recipe({
  base: {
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
    // 确认 = 主色按钮（照 Button 的 primary 档：主色底 + 主色上的前景）；tone=danger 由变体换错误色。
    background: vars.color.semantic.background.primary.default,
    color: vars.color.semantic.content.onPrimary,
    font: "inherit",
    fontSize: vars.typography.fontSize.sm,
    lineHeight: vars.typography.lineHeight.md,
    cursor: "pointer",
    selectors: {
      "&[aria-disabled='true']": { cursor: "not-allowed", opacity: vars.opacity.disabled },
      "&[data-disabled]": { cursor: "not-allowed", opacity: vars.opacity.disabled },
      "&:focus-visible": {
        outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
        outlineOffset: "-2px",
      },
    },
    "@media": {
      "(hover: hover)": {
        selectors: {
          "&:hover:not([aria-disabled='true']):not([data-disabled])": {
            background: vars.color.semantic.background.primary.hover,
          },
        },
      },
    },
  },
  variants: {
    tone: {
      default: {},
      danger: {
        background: vars.color.semantic.background.danger.default,
        "@media": {
          "(hover: hover)": {
            selectors: {
              "&:hover:not([aria-disabled='true']):not([data-disabled])": {
                background: vars.color.semantic.background.danger.hover,
              },
            },
          },
        },
      },
    },
  },
  defaultVariants: { tone: "default" },
});

/** 触发器（上游 `.trigger`）：32px 外壳、`radius.md`、`background.surface` 底。 */
export const alertDialogTriggerStyle = style({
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
});

/** 遮罩（上游 `.backdrop`）：铺满视口、只铺 `background.overlay`（上游模糊值是 `none`）。 */
export const alertDialogBackdropStyle = style({
  position: "fixed",
  inset: 0,
  background: vars.color.semantic.background.overlay,
});

/** 标题（上游 `.title`）：16/24/500、可与警告图标同行。 */
export const alertDialogTitleStyle = style({
  display: "flex",
  alignItems: "flex-start",
  gap: vars.space["2"],
  margin: 0,
  color: vars.color.semantic.content.primary,
  fontSize: vars.typography.fontSize.xl,
  lineHeight: vars.typography.lineHeight.xl,
  fontWeight: vars.typography.fontWeight.medium,
});

/** 警告图标（上游 `.warningIcon`）：琥珀色、与标题第一行对齐。 */
export const alertDialogWarningIconStyle = style({
  flex: "none",
  marginBlockStart: "3px",
  color: vars.color.semantic.content.warning,
});

/** 描述（上游 `.description`）：14/24 二级字色。 */
export const alertDialogDescriptionStyle = style({
  margin: 0,
  color: vars.color.semantic.content.secondary,
  fontSize: vars.typography.fontSize.lg,
  lineHeight: vars.typography.lineHeight.xl,
});

/** 正文（上游 `.body`）：13/20 二级字色。 */
export const alertDialogBodyStyle = style({
  minWidth: 0,
  color: vars.color.semantic.content.secondary,
  fontSize: vars.typography.fontSize.md,
  lineHeight: vars.typography.lineHeight.lg,
});

/** 动作行（上游 `.actions`）：右对齐、8px 缝、上 12 缝。 */
export const alertDialogActionsStyle = style({
  display: "flex",
  alignItems: "center",
  justifyContent: "flex-end",
  gap: vars.space["2"],
  marginBlockStart: vars.space["3"],
});

/** 取消按钮（上游 `.action`）：28px 幽灵按钮。 */
export const alertDialogActionStyle = style({
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  boxSizing: "border-box",
  height: "28px",
  paddingBlock: 0,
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
    "&[aria-disabled='true']": { cursor: "not-allowed", opacity: vars.opacity.disabled },
    "&[data-disabled]": { cursor: "not-allowed", opacity: vars.opacity.disabled },
    "&:focus-visible": {
      outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
      outlineOffset: "-2px",
    },
  },
  "@media": {
    "(hover: hover)": {
      selectors: {
        "&:hover:not([aria-disabled='true']):not([data-disabled])": {
          background: vars.color.semantic.background.neutral.hover,
        },
      },
    },
  },
});
