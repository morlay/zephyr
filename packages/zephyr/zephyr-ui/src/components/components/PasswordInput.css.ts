// 密码输入：ui-sdk `password-input` 的多 part 样式（slots = root / control / toggle）——
// 视觉自写（原 `PasswordInput.module.css`）：外壳照上游 `Input.module.css` 的 `.wrap`（32px 高、0.5px
// `border.strong` 描边、`radius.md`、`background.surface` 底），尾部显示 / 隐藏按钮照 `SearchField.module.css` 的
// `.clear`（24×24、`radius.sm`、hover 底、focus-visible 环内缩 2px）。
// 变体吃 ui-sdk `password-input` 的 part state `disabled`（控件整体禁用把字色降一档 + 不可编辑光标）；
// `visible` / `capsLock` / `filled` 不改这里的视觉（图标与无障碍名由 TSX 换）。
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 悬停档的挡板：禁用（原生 disabled 与组内 `aria-disabled`）时伪类仍会命中。 */
const liveGate = ":not(:disabled):not([aria-disabled='true'])";

/** 密码输入的 part（root / control / toggle）：变体 `disabled` 吃 ui-sdk `password-input` 的 part state。 */
export const passwordInputRecipe = slotsRecipe({
  slots: ["root", "control", "toggle"],
  base: {
    root: {
      boxSizing: "border-box",
      display: "inline-flex",
      alignItems: "center",
      // 2px 的缝小于 our 最小刻度，用布局尺寸给（不取整）。
      columnGap: "2px",
      height: "32px",
      paddingBlock: 0,
      paddingInline: `${vars.space["2"]} ${vars.space["1"]}`,
      border: `0.5px solid ${vars.color.semantic.border.strong}`,
      borderRadius: vars.radius.md,
      background: vars.color.semantic.background.surface,
      cursor: "text",
      selectors: {
        "&:focus-within": { borderColor: vars.color.semantic.border.accent },
      },
    },
    control: {
      flex: 1,
      minWidth: 0,
      width: "100%",
      padding: 0,
      border: "none",
      outline: "none",
      background: "transparent",
      fontFamily: "inherit",
      fontSize: vars.typography.fontSize.lg,
      lineHeight: vars.typography.lineHeight.xl,
      color: vars.color.semantic.content.primary,
      selectors: {
        "&::placeholder": { color: vars.color.semantic.content.tertiary },
      },
      "@media": {
        // 粗指针设备（触屏）的输入框字号升到 16px：iOS 才不会聚焦时放缩。
        "(pointer: coarse)": { fontSize: vars.typography.fontSize.xl },
      },
    },
    toggle: {
      flex: "none",
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      width: "24px",
      height: "24px",
      padding: 0,
      border: "none",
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
            [`&:hover${liveGate}`]: { background: vars.color.semantic.background.neutral.hover },
          },
        },
      },
    },
  },
  variants: {
    disabled: {
      true: {
        root: { cursor: "not-allowed" },
        control: { color: vars.color.semantic.content.tertiary, cursor: "not-allowed" },
        toggle: { cursor: "default", opacity: vars.opacity.disabled },
      },
    },
  },
});
