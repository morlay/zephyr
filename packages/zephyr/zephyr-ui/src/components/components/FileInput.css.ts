// 文件输入：拖放卡的视觉重写自上游 `ui-primitives` 的 `DropZone.module.css`（不再 import 上游表，token 换 our
// semantic），原 `FileInput.module.css` 与 `FileInput.extra.module.css` 一并迁进来 —— 文件列表与移除按钮是本包自写
// （行照本包 ListRow 的 34px 行、移除按钮照 IconButton 的 24×24 小方按钮）。
//
// variants 吃 ui-sdk `file-input` 的 part state：拖放区的 `dragging` / `dragReject`（上游挂 `.zone[data-active]`）与
// `disabled`（拖放区 / 项 / 移除按钮各有一个 recipe）；列表项的 `disabled`。
// 上游 `.card` 的 `backdrop-filter: blur(6px)` 不搬：毛玻璃材质只有 `surface.css.ts` 一份（表单里的半透明底背后
// 就是页面底色，视觉与上游同一档）。上游 `data-quiet` 的隐身档不搬（本包拖放区始终可见）。
import { globalStyle, keyframes, style } from "@vanilla-extract/css";
import { recipe } from "@vanilla-extract/recipes";
import { vars } from "../../theme/tokens.ts";

/** 拖放卡入场（上游 `zoneIn`：140ms ease-out 的一次性淡入）。 */
const zoneIn = keyframes({
  from: { opacity: 0 },
  to: { opacity: 1 },
});

/** 禁用档：禁用光标（或单纯 0.4 透明）。 */
const inactiveState = {
  cursor: "not-allowed",
  opacity: vars.opacity.disabled,
} as const;

/** 整列的根：拖放卡 + 文件列表。 */
export const fileInputRootStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: vars.space["2"],
  minWidth: 0,
});

/** 拖放卡 recipe（上游 `.card`）：ui-sdk `file-input` 的 `dropzone` part state `dragging` / `dragReject` / `disabled`。 */
export const fileInputDropzoneRecipe = recipe({
  base: {
    boxSizing: "border-box",
    flex: "none",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: vars.space["2"],
    minWidth: 0,
    width: "100%",
    padding: vars.space["3"],
    overflow: "hidden",
    color: vars.color.semantic.content.tertiary,
    border: `1.5px dashed ${vars.color.semantic.border.default}`,
    borderRadius: vars.radius.lg,
    background: `color-mix(in srgb, ${vars.color.semantic.background.base} 72%, transparent)`,
    transition: `color ${vars.motion.duration.fast} ${vars.motion.ease.decelerate}, background-color ${vars.motion.duration.fast} ${vars.motion.ease.decelerate}, border-color ${vars.motion.duration.fast} ${vars.motion.ease.decelerate}`,
    animation: `${zoneIn} ${vars.motion.duration.fast} ${vars.motion.ease.decelerate}`,
    "@media": {
      "(prefers-reduced-motion: reduce)": { transition: "none", animation: "none" },
    },
  },
  variants: {
    // 拖入：描边换 business 蓝、文案升一档、底上叠 8% 的蓝 tint（上游 `.zone[data-active] .card` 用
    // `--dsw-alias-brand-primary-new-colorprimary-new-color` = deepseek-500 蓝，不是主色 `brand-primary`）。
    dragging: {
      true: {
        color: vars.color.semantic.content.secondary,
        borderColor: vars.color.semantic.background.accent.default,
        background: `linear-gradient(color-mix(in srgb, ${vars.color.semantic.background.accent.default} 8%, transparent)), color-mix(in srgb, ${vars.color.semantic.background.base} 72%, transparent)`,
      },
    },
    // 拖进来的文件类型 / 数量不合规：描边换错误色（ui-sdk 的 `dragReject`）。
    dragReject: { true: { borderColor: vars.color.semantic.border.danger } },
    disabled: { true: { opacity: vars.opacity.disabled } },
  },
});

// 图标是上传箭头（上游 `.card svg` 的 20px 方盒）：后代选择器不是 VE 的 selectors 形态（`&` 必须是 target），走 globalStyle。
globalStyle(`${fileInputDropzoneRecipe.classNames.base} svg`, {
  flex: "none",
  width: "20px",
  height: "20px",
});

/** 拖放区里的提示文案（上游 `.label`）：13/18/500 三级字色，居中折行（上游是单行截断，本包这一格会折行）。 */
export const fileInputLabelStyle = style({
  maxWidth: "100%",
  overflow: "hidden",
  fontSize: vars.typography.fontSize.md,
  fontWeight: vars.typography.fontWeight.medium,
  lineHeight: vars.typography.lineHeight.md,
  textOverflow: "ellipsis",
  whiteSpace: "normal",
  textAlign: "center",
});

/** 选文件按钮 recipe：ui-sdk `file-input` 的 `disabled` state（组禁用落 `aria-disabled` + 原生 `disabled`）。 */
export const fileInputTriggerRecipe = recipe({
  base: {
    boxSizing: "border-box",
    display: "inline-flex",
    alignItems: "center",
    height: "28px",
    paddingBlock: 0,
    paddingInline: vars.space["3"],
    border: `0.5px solid ${vars.color.semantic.border.strong}`,
    borderRadius: vars.radius.sm,
    background: vars.color.semantic.background.surface,
    color: vars.color.semantic.content.primary,
    font: "inherit",
    fontSize: vars.typography.fontSize.md,
    lineHeight: vars.typography.lineHeight.lg,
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
  },
  variants: {
    disabled: { true: inactiveState },
  },
});

/** 已选文件列表。 */
export const fileInputListStyle = style({
  display: "flex",
  flexDirection: "column",
  minWidth: 0,
  margin: 0,
  padding: 0,
  listStyle: "none",
});

/** 列表里的一行 recipe：ui-sdk `file-input` 的 `item` part state `disabled`。 */
export const fileInputItemRecipe = recipe({
  base: {
    boxSizing: "border-box",
    display: "flex",
    alignItems: "center",
    gap: vars.space["2"],
    minWidth: 0,
    minHeight: "34px",
    paddingBlock: vars.space["2"],
    paddingInline: vars.space["1"],
    borderBlockEnd: `0.5px solid ${vars.color.semantic.border.default}`,
    color: vars.color.semantic.content.primary,
    fontSize: vars.typography.fontSize.md,
    lineHeight: vars.typography.lineHeight.lg,
    selectors: {
      "&:last-child": { borderBlockEnd: 0 },
      "&:focus-visible": {
        outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
        outlineOffset: "-2px",
      },
    },
  },
  variants: {
    disabled: { true: { opacity: vars.opacity.disabled } },
  },
});

/** 文件名：吃满剩余宽度、单行截断。 */
export const fileInputItemNameStyle = style({
  flex: 1,
  minWidth: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});

/** 文件大小：三级字色的 12/18 等宽数字。 */
export const fileInputItemMetaStyle = style({
  flex: "none",
  color: vars.color.semantic.content.tertiary,
  fontSize: vars.typography.fontSize.sm,
  lineHeight: vars.typography.lineHeight.md,
  fontVariantNumeric: "tabular-nums",
});

/** 移除按钮 recipe：ui-sdk `file-input` 的 `item-remove` part state `disabled`。 */
export const fileInputRemoveRecipe = recipe({
  base: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flex: "none",
    width: "24px",
    height: "24px",
    padding: 0,
    border: 0,
    borderRadius: vars.radius.sm,
    background: "transparent",
    color: vars.color.semantic.content.tertiary,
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
          "&:hover:not(:disabled):not([aria-disabled='true'])": {
            background: vars.color.semantic.background.neutral.hover,
            color: vars.color.semantic.content.primary,
          },
        },
      },
    },
  },
  variants: {
    disabled: { true: inactiveState },
  },
});
