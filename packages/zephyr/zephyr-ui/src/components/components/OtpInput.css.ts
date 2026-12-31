// 一次性口令：上游 `ui-primitives` 没有同名片，视觉自写（原 `OtpInput.module.css`）—— 格子照上游
// `Input.module.css` 的 `.wrap`（0.5px `border.strong` 描边、`radius.md`、`background.surface` 底），当前格描边换
// `border.accent`（聚焦档的 business 蓝，与 Input 的聚焦边框同值），空格画一根光标（`data-fake-caret`：真光标被
// 透明 input 藏掉了）。
//
// 多 part → `slotsRecipe`：slots 取 ui-sdk `otp-input` 的 part 名（root / group / slot）；变体吃 part state：
// `disabled`（根禁用落 `aria-disabled` + `data-disabled`，单格禁用也落同一属性）与 `focused`（当前格）。
// 已填档（`data-filled`）是 ui-sdk 的纯属性落点，用 selectors 写。
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 口令输入的 part（root / group / slot）：变体 `disabled` / `focused`。 */
export const otpInputRecipe = slotsRecipe({
  slots: ["root", "group", "slot"],
  base: {
    root: { display: "inline-flex", minWidth: 0 },
    group: {
      display: "flex",
      alignItems: "center",
      // 上游 6px 缝按 our 4px 刻度取整到 8（等距取大）。
      gap: vars.space["2"],
    },
    slot: {
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      boxSizing: "border-box",
      width: "40px",
      height: "44px",
      border: `0.5px solid ${vars.color.semantic.border.strong}`,
      borderRadius: vars.radius.md,
      background: vars.color.semantic.background.surface,
      color: vars.color.semantic.content.primary,
      fontSize: vars.typography.fontSize.xl,
      lineHeight: vars.typography.lineHeight.xl,
      fontWeight: vars.typography.fontWeight.medium,
      fontVariantNumeric: "tabular-nums",
      selectors: {
        // 已填：描边抬一档（strong → default）。
        "&[data-filled]": { borderColor: vars.color.semantic.border.default },
        // 空格的假光标：一根竖线（真光标被透明 input 藏掉了）。
        "&[data-fake-caret]::after": {
          content: '""',
          width: "1px",
          height: "20px",
          background: vars.color.semantic.content.primary,
        },
      },
    },
  },
  variants: {
    disabled: {
      true: {
        // 根禁用：禁用光标 + our 禁用浓度（上游 0.5 统一到 0.4）。
        root: { cursor: "not-allowed", opacity: vars.opacity.disabled },
        slot: { color: vars.color.semantic.content.tertiary },
      },
    },
    // 当前格（打字会落进来的那一格）：描边换聚焦色（`border.accent`，business 蓝）。
    focused: { true: { slot: { borderColor: vars.color.semantic.border.accent } } },
  },
});
