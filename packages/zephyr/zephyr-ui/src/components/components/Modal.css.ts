// 模态框：视觉重写自上游 `ui-primitives` 的 `Modal.module.css`（不再 import 上游表，token 换 our semantic）——
// 原 `Modal.extra.module.css` 的 top layer 定位一并收进来。
//
// 上游的遮罩与卡片是「固定容器 `.root` 里的两块」（`.root` 同时给居中、视口边距与底色）；ui-sdk 的遮罩与卡片各自
// 进 top layer（popover），没有 `.root` —— 所以卡片自己给 `position: fixed` + `inset: 0` + `margin: auto` 居中，
// 遮罩自己铺满视口。
//
// 上游的 `--dsw-mask-blur` 值是 `none`（遮罩只铺 `bg-mask-1`，没有模糊），our 遮罩因此只铺 `background.overlay`；
// `backdropBlur=false` 没有可关的模糊档（props 保留以对齐调用方，不落视觉）。
//
// variants：card / mask 两个 recipe 吃 ui-sdk `dialog` 的 `open` part state（退场期 open=false、元素还挂着 → 淡出）；
// 标题与正文两个 recipe 吃设计变体 `tone="warning"`（上游 `.warning .title` 的 flex 排布与 `.warning .header + .body` 的零缝）。
import { keyframes, style } from "@vanilla-extract/css";
import { recipe } from "@vanilla-extract/recipes";
import { vars } from "../../theme/tokens.ts";

/** 进场（上游 `modalEnter`）：卡片与遮罩一起淡入。 */
const modalEnter = keyframes({
  from: { opacity: 0 },
  to: { opacity: 1 },
});

/** 遮罩 recipe：ui-sdk `dialog` 的 `backdrop` part state `open`。 */
export const modalMaskRecipe = recipe({
  base: {
    position: "fixed",
    inset: 0,
    background: vars.color.semantic.background.overlay,
    animation: `${modalEnter} ${vars.motion.duration.normal} ${vars.motion.ease.standard}`,
    transition: `opacity ${vars.motion.duration.fast} ${vars.motion.ease.standard}`,
    "@media": {
      "(prefers-reduced-motion: reduce)": { animation: "none", transition: "none" },
    },
  },
  variants: {
    open: { true: {}, false: { opacity: 0 } },
  },
});

/** 卡片 recipe（上游 `.dialog`）：ui-sdk `dialog` 的 `content` part state `open`。 */
export const modalCardRecipe = recipe({
  base: {
    boxSizing: "border-box",
    // popover 居中：top layer 元素的 `inset: 0` + `margin: auto`（上游靠 `.root` 的 flex 居中）。
    position: "fixed",
    inset: 0,
    margin: "auto",
    height: "fit-content",
    width: "min(380px, calc(100vw - 48px))",
    maxHeight: "calc(100dvh - 48px)",
    display: "flex",
    flexDirection: "column",
    gap: vars.space["5"],
    padding: 0,
    paddingBlockEnd: vars.space["6"],
    overflow: "hidden",
    border: 0,
    borderRadius: vars.radius.xl,
    background: vars.color.semantic.background.raised,
    boxShadow: vars.shadow.xl,
    animation: `${modalEnter} ${vars.motion.duration.normal} ${vars.motion.ease.standard}`,
    transition: `opacity ${vars.motion.duration.fast} ${vars.motion.ease.standard}`,
    selectors: {
      // 卡片是焦点陷阱的入口，浏览器环不叠在这张卡上（上游 `.dialog:focus`）。
      "&:focus": { outline: "none" },
    },
    "@media": {
      "(prefers-reduced-motion: reduce)": { animation: "none", transition: "none" },
    },
  },
  variants: {
    open: { true: {}, false: { opacity: 0 } },
  },
});

/** 内容列（上游 `.content`）：标题行 / 描述 / 正文都在这列里。 */
export const modalContentStyle = style({
  display: "flex",
  flexDirection: "column",
  width: "100%",
});

/** 标题行（上游 `.header`）：左右两端对齐，22 24 12 内距。 */
export const modalHeaderStyle = style({
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: vars.space["2"],
  // 上游 22 取整到 our 刻度 24（等距取大）。
  paddingBlockStart: vars.space["6"],
  paddingBlockEnd: vars.space["3"],
  paddingInline: vars.space["6"],
});

/** 标题 recipe（上游 `.title`）：`tone="warning"` 时标题与警告图标同行（上游 `.warning .title`）。 */
export const modalTitleRecipe = recipe({
  base: {
    margin: 0,
    fontSize: vars.typography.fontSize.xl,
    lineHeight: vars.typography.lineHeight.xl,
    fontWeight: vars.typography.fontWeight.medium,
    color: vars.color.semantic.content.primary,
  },
  variants: {
    tone: {
      warning: {
        display: "flex",
        alignItems: "flex-start",
        gap: vars.space["2"],
      },
    },
  },
});

/** 警告图标（上游 `.warningIcon`）：琥珀色、与标题第一行对齐。 */
export const modalWarningIconStyle = style({
  flex: "none",
  marginTop: "3px",
  color: vars.color.semantic.content.warning,
});

/** 关窗按钮（上游 `.close`）：28×28 方按钮、二级字色、`radius.sm`。 */
export const modalCloseStyle = style({
  flex: "none",
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  width: "28px",
  height: "28px",
  padding: 0,
  border: "none",
  borderRadius: vars.radius.sm,
  background: "transparent",
  color: vars.color.semantic.content.secondary,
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
        "&:hover:not(:disabled):not([aria-disabled='true'])": {
          background: vars.color.semantic.background.neutral.hover,
        },
      },
    },
  },
});

/** 描述（上游 `.description`）：14/24 主字色、24 左右内距。 */
export const modalDescriptionStyle = style({
  margin: 0,
  paddingInline: vars.space["6"],
  fontSize: vars.typography.fontSize.lg,
  lineHeight: vars.typography.lineHeight.xl,
  fontWeight: vars.typography.fontWeight.regular,
  color: vars.color.semantic.content.primary,
});

/** 正文 recipe（上游 `.body`）：紧跟标题行时 8px 缝（上游 `.header + .body`），`tone="warning"` 时 0。 */
export const modalBodyRecipe = recipe({
  base: {
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
    marginTop: vars.space["5"],
    paddingInline: vars.space["6"],
    selectors: {
      [`${modalHeaderStyle} + &`]: { marginTop: vars.space["2"] },
    },
  },
  variants: {
    tone: {
      warning: {
        selectors: {
          [`${modalHeaderStyle} + &`]: { marginTop: 0 },
        },
      },
    },
  },
});

/** 动作行（上游 `.footer`）：右对齐、8px 缝、24 左右内距。 */
export const modalFooterStyle = style({
  display: "flex",
  alignItems: "center",
  justifyContent: "flex-end",
  gap: vars.space["2"],
  paddingInline: vars.space["6"],
});
