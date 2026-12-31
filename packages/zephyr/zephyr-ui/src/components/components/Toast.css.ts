// 顶部横幅：视觉重写自上游 `ui-primitives` 的 `Toast.module.css`（不再 import 上游表，token 换 our semantic）。
//
// 上游的横幅表面在两种主题下都是深色（`toast-bg` / `toast-label` / `toast-action` 是静态三件套）；our design system
// 的浮层表面统一走语义层（随深浅主题跟随），所以底色落 `background.raised`、文字落 `content.primary`、动作落
// `content.accent`（链接蓝；上游 `--dsw-alias-toast-action` = deepseek-400；悬停加深到 `content.linkHover`，上游那条
// `opacity: 0.8` 的悬停档不写字面量透明度）。
//
// 动效：入场 160ms（上游 `dsh-toast-in`，= our `duration.normal`）与延迟淡出 1000ms（淡出时长与 `Toast.tsx` 的
// `FADE_MS` 必须一致，两者都由 `--dsh-toast-hold` 对齐保持时长）。延迟与周期不是「过渡时长」语义，按上游值落字面量；
// `--dsh-toast-hold` 是组件内联写的运行时变量（同时驱动卸载计时）。
//
// variants 是设计变体 `tone`（`success` 换成功勾与成功色；缺省按警告色），没有 ui-sdk state。
import { keyframes, style } from "@vanilla-extract/css";
import { recipe } from "@vanilla-extract/recipes";
import { vars } from "../../theme/tokens.ts";

/** 入场：从上方 6px 滑进（上游 `dsh-toast-in`）。 */
const toastIn = keyframes({
  from: { opacity: 0, transform: "translate(-50%, -6px)" },
  to: { opacity: 1, transform: "translate(-50%, 0)" },
});

/** 延迟淡出：保持时长走 `--dsh-toast-hold`（上游 `dsh-toast-fade`）。 */
const toastFade = keyframes({
  to: { opacity: 0, visibility: "hidden" },
});

/** 横幅本体：贴在视口上方居中（有锚点时 `left` 由组件内联覆盖），不吃指针。 */
export const toastStyle = style({
  position: "fixed",
  top: vars.space["10"],
  left: "50%",
  zIndex: vars.zIndex.toast,
  pointerEvents: "none",
  display: "flex",
  alignItems: "center",
  gap: vars.space["3"],
  width: "max-content",
  maxWidth: "min(640px, calc(100vw - 48px))",
  paddingBlock: vars.space["3"],
  paddingInline: vars.space["4"],
  borderRadius: vars.radius.lg,
  background: vars.color.semantic.background.raised,
  color: vars.color.semantic.content.primary,
  fontSize: vars.typography.fontSize.lg,
  lineHeight: vars.typography.lineHeight.xl,
  boxShadow: vars.shadow.lg,
  transform: "translateX(-50%)",
  animation: `${toastIn} ${vars.motion.duration.normal} ${vars.motion.ease.decelerate}, ${toastFade} 1000ms ease var(--dsh-toast-hold, 3000ms) forwards`,
  "@media": {
    // 降低动效时去掉滑入；那条延迟淡出（透明度变化，不是位移）照旧把横幅收掉。
    "(prefers-reduced-motion: reduce)": {
      animation: `${toastFade} 1000ms ease var(--dsh-toast-hold, 3000ms) forwards`,
    },
  },
});

/** 前导图标 recipe：设计变体 `tone`（缺省警告色、`success` 换成功色）。 */
export const toastIconRecipe = recipe({
  base: {
    display: "grid",
    placeItems: "center",
    flex: "none",
  },
  variants: {
    tone: {
      warning: { color: vars.color.semantic.content.warning },
      success: { color: vars.color.semantic.content.success },
    },
  },
  defaultVariants: { tone: "warning" },
});

/** 文案块。 */
export const toastTextStyle = style({ minWidth: 0 });

/** 内联动作：横幅本身不吃指针，只有这段动作文字吃（上游 `.action` 的 `pointer-events: auto`）。 */
export const toastActionStyle = style({
  display: "inline",
  padding: 0,
  border: 0,
  background: "transparent",
  color: vars.color.semantic.content.accent,
  font: "inherit",
  cursor: "pointer",
  marginInline: "3px",
  pointerEvents: "auto",
  selectors: {
    "&:focus-visible": {
      outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
      outlineOffset: vars.focusRing.offset,
    },
  },
  "@media": {
    "(hover: hover)": {
      selectors: { "&:hover": { color: vars.color.semantic.content.linkHover } },
    },
  },
});
