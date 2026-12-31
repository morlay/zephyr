// 图片裁剪：视觉自写（上游 `ui-primitives` 没有同名件）—— 视口 240px 高、`radius.lg`、`background.raised` 底
// （位置 / 裁切由 ui-sdk 的内联样式给）；裁剪框前景色描边 + 一圈 `color-mix` 的 `background.base` 遮罩（视口
// `overflow: hidden` 裁掉框外那头）；三分线只在 `dragging` state 时出现；把手 10px 方块按 `position` state 摆在
// 框的边与角上；控件行的按钮照上游 `Input.module.css` 的 `.wrap` 档，缩放滑块用原生 range + `accent-color`。
//
// 多 part → `slotsRecipe`：slots 取 ui-sdk `image-cropper` 的 part 名（root / viewport / image / selection / grid /
// handle / zoom / rotate / flip）；变体吃 part state：`dragging`（三分线出现）、`disabled`（选中框 / 滑块的 0.4 与
// 不可拖光标）、`position`（八个把手的摆位）。
import { style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 悬停档的挡板：禁用（含 focusableWhenDisabled 的 `aria-disabled`）时伪类仍会命中。 */
const liveGate = ":not(:disabled):not([aria-disabled='true'])";

/** 旋转 / 翻转共用的一枚按钮（28px 描边按钮，照上游 Input 的 `.wrap` 档）。 */
const controlBase = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  flex: "none",
  height: "28px",
  paddingBlock: 0,
  // 10px 取整到 our 刻度 12（等距取大）。
  paddingInline: vars.space["3"],
  boxSizing: "border-box",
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
    "&:disabled": { cursor: "not-allowed", opacity: vars.opacity.disabled },
    "&[aria-disabled='true']": { cursor: "not-allowed", opacity: vars.opacity.disabled },
  },
  "@media": {
    "(hover: hover)": {
      selectors: {
        [`&:hover${liveGate}`]: { background: vars.color.semantic.background.neutral.hover },
      },
    },
  },
} as const;

/** 图片裁剪的 part：变体 `dragging` / `disabled` / `position` 吃 ui-sdk `image-cropper` 的 part state。 */
export const imageCropperRecipe = slotsRecipe({
  slots: ["root", "viewport", "image", "selection", "grid", "handle", "zoom", "rotate", "flip"],
  base: {
    root: { display: "inline-flex", flexDirection: "column", gap: vars.space["2"], minWidth: 0 },
    viewport: {
      boxSizing: "border-box",
      width: "320px",
      height: "240px",
      borderRadius: vars.radius.lg,
      background: vars.color.semantic.background.raised,
    },
    image: { maxWidth: "none", maxHeight: "none" },
    // 裁剪框：白描边（`content.onAccent` = 两模式同值的白 —— 压在任意图片上的框线需要固定白，
    // 不能换 `onPrimary`：主色上的前景在深色模式近黑，压在图上会看不见）+ 框外遮罩（颜色走 token 的 color-mix）。
    selection: {
      boxSizing: "border-box",
      border: `1px solid ${vars.color.semantic.content.onAccent}`,
      boxShadow: `0 0 0 9999px color-mix(in srgb, ${vars.color.semantic.background.base} 60%, transparent)`,
      cursor: "move",
      selectors: {
        "&:focus-visible": {
          outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
          outlineOffset: vars.focusRing.offset,
        },
      },
    },
    // 三分线：两层伪元素画三条参考线，只在拖动时出现（`dragging` 变体把 opacity 抬到 1）。
    grid: {
      selectors: {
        "&::before": {
          content: '""',
          position: "absolute",
          inset: 0,
          opacity: 0,
          transition: `opacity ${vars.motion.duration.fast} ${vars.motion.ease.standard}`,
          backgroundImage: `linear-gradient(to right, transparent calc(33.333% - 0.5px), ${vars.color.semantic.content.onAccent} calc(33.333% - 0.5px), ${vars.color.semantic.content.onAccent} calc(33.333% + 0.5px), transparent calc(33.333% + 0.5px)), linear-gradient(to right, transparent calc(66.666% - 0.5px), ${vars.color.semantic.content.onAccent} calc(66.666% - 0.5px), ${vars.color.semantic.content.onAccent} calc(66.666% + 0.5px), transparent calc(66.666% + 0.5px))`,
        },
        "&::after": {
          content: '""',
          position: "absolute",
          inset: 0,
          opacity: 0,
          transition: `opacity ${vars.motion.duration.fast} ${vars.motion.ease.standard}`,
          backgroundImage: `linear-gradient(to bottom, transparent calc(33.333% - 0.5px), ${vars.color.semantic.content.onAccent} calc(33.333% - 0.5px), ${vars.color.semantic.content.onAccent} calc(33.333% + 0.5px), transparent calc(33.333% + 0.5px)), linear-gradient(to bottom, transparent calc(66.666% - 0.5px), ${vars.color.semantic.content.onAccent} calc(66.666% - 0.5px), ${vars.color.semantic.content.onAccent} calc(66.666% + 0.5px), transparent calc(66.666% + 0.5px))`,
        },
      },
      "@media": {
        "(prefers-reduced-motion: reduce)": {
          selectors: { "&::before": { transition: "none" }, "&::after": { transition: "none" } },
        },
      },
    },
    // 把手：10px 方块，按 `position` 变体摆到框的边与角上（框是定位上下文）。
    handle: {
      position: "absolute",
      boxSizing: "border-box",
      width: "10px",
      height: "10px",
      border: `1px solid ${vars.color.semantic.content.onAccent}`,
      borderRadius: vars.radius.xs,
      background: vars.color.semantic.background.surface,
      selectors: {
        "&:focus-visible": {
          outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
          outlineOffset: "1px",
        },
      },
    },
    // 缩放滑块：原生 range + `accent-color`（主色，对齐上游原生控件的 `accent-color: brand-primary`）。
    zoom: {
      flex: 1,
      minWidth: 0,
      accentColor: vars.color.semantic.background.primary.default,
      selectors: {
        "&:focus-visible": {
          outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
          outlineOffset: vars.focusRing.offset,
        },
      },
    },
    rotate: controlBase,
    flip: controlBase,
  },
  variants: {
    // 拖动中：三分线出现。
    dragging: {
      true: {
        grid: {
          selectors: {
            "&::before": { opacity: 1 },
            "&::after": { opacity: 1 },
          },
        },
      },
    },
    // 禁用：选中框不可拖、0.4；滑块同样 0.4（上游 `.root[data-disabled] .zoom, .selection`）。
    disabled: {
      true: {
        selection: { cursor: "default", opacity: vars.opacity.disabled },
        zoom: { opacity: vars.opacity.disabled },
      },
    },
    // 把手的八个摆位（ui-sdk 的 `position` part state）：-5px 是半个把手的布局尺寸。
    position: {
      n: { handle: { top: "-5px", left: "50%", translate: "-50% 0", cursor: "ns-resize" } },
      s: { handle: { bottom: "-5px", left: "50%", translate: "-50% 0", cursor: "ns-resize" } },
      e: { handle: { right: "-5px", top: "50%", translate: "0 -50%", cursor: "ew-resize" } },
      w: { handle: { left: "-5px", top: "50%", translate: "0 -50%", cursor: "ew-resize" } },
      ne: { handle: { top: "-5px", right: "-5px", cursor: "nesw-resize" } },
      sw: { handle: { bottom: "-5px", left: "-5px", cursor: "nesw-resize" } },
      nw: { handle: { top: "-5px", left: "-5px", cursor: "nwse-resize" } },
      se: { handle: { bottom: "-5px", right: "-5px", cursor: "nwse-resize" } },
    },
  },
});

/** 控件行（上游 `.controls`）：缩放滑块 + 旋转 / 翻转按钮一行。 */
export const imageCropperControlsStyle = style({
  display: "flex",
  alignItems: "center",
  gap: vars.space["2"],
  minWidth: 0,
});
