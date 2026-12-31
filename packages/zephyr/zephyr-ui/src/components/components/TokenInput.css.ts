// 令牌输入：ui-sdk `token-input` 的多 part 样式（slots = editor / token / token-remove）——
// 视觉自写（原 `TokenInput.module.css`）：外壳照上游 `Input.module.css` 的 `.wrap`（0.5px `border.strong` 描边、
// `radius.md`、`background.surface` 底、14/24 主字色、三级字色 placeholder）；令牌 chip 照本包 `pill.css.ts` 的
// 按下档（`background.neutral.active` 底 + `border.strong` 内描边）。
// 变体吃 ui-sdk 的 part state：编辑区 `empty` / `disabled` / `readOnly`，令牌 `selected` / `pending` /
// `unresolved`，删除按钮 `disabled` / `readOnly`（那时它直接不显示）。
// 空时的提示画在编辑区的 `aria-placeholder` 上（ui-sdk 把 placeholder 写在那里）。
import { style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 令牌输入的 part（editor / token / token-remove）：变体吃 ui-sdk `token-input` 的 part state。 */
export const tokenInputRecipe = slotsRecipe({
  slots: ["editor", "token", "token-remove"],
  base: {
    editor: {
      position: "relative",
      boxSizing: "border-box",
      minHeight: "32px",
      paddingBlock: vars.space["1"],
      paddingInline: vars.space["2"],
      border: `0.5px solid ${vars.color.semantic.border.strong}`,
      borderRadius: vars.radius.md,
      background: vars.color.semantic.background.surface,
      color: vars.color.semantic.content.primary,
      fontFamily: "inherit",
      fontSize: vars.typography.fontSize.lg,
      lineHeight: vars.typography.lineHeight.xl,
      cursor: "text",
      selectors: {
        "&:focus-within": { borderColor: vars.color.semantic.border.accent },
      },
    },
    token: {
      boxSizing: "border-box",
      display: "inline-flex",
      alignItems: "center",
      gap: vars.space["1"],
      maxWidth: "100%",
      // 1px 的外距与内距都小于 our 最小刻度：用布局尺寸给（不取整）。
      marginBlock: 0,
      marginInline: "1px",
      paddingBlock: "1px",
      paddingInline: `${vars.space["2"]} ${vars.space["1"]}`,
      borderRadius: vars.radius.sm,
      background: vars.color.semantic.background.neutral.active,
      boxShadow: `inset 0 0 0 1px ${vars.color.semantic.border.strong}`,
      color: vars.color.semantic.content.primary,
      fontSize: vars.typography.fontSize.md,
      lineHeight: vars.typography.lineHeight.lg,
      verticalAlign: "baseline",
    },
    "token-remove": {
      flex: "none",
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      width: "14px",
      height: "14px",
      borderRadius: vars.radius.xs,
      color: vars.color.semantic.content.secondary,
      cursor: "pointer",
      selectors: {
        // 整个输入禁用 / 只读时删除按钮不显示（ui-sdk 在这块上落 `data-disabled` / `data-readonly`）。
        "&[data-disabled]": { display: "none" },
        "&[data-readonly]": { display: "none" },
      },
      "@media": {
        "(hover: hover)": {
          selectors: { "&:hover": { background: vars.color.semantic.background.neutral.hover } },
        },
      },
    },
  },
  variants: {
    empty: {
      true: {
        editor: {
          selectors: {
            "&::before": {
              content: "attr(aria-placeholder)",
              position: "absolute",
              color: vars.color.semantic.content.tertiary,
              pointerEvents: "none",
            },
          },
        },
      },
    },
    disabled: {
      true: { editor: { cursor: "not-allowed", color: vars.color.semantic.content.tertiary } },
    },
    readOnly: {
      true: { editor: { color: vars.color.semantic.content.tertiary } },
    },
    selected: {
      true: {
        token: {
          background: vars.color.semantic.background.neutral.hover,
          boxShadow: `inset 0 0 0 1px ${vars.color.semantic.border.default}`,
        },
      },
    },
    pending: {
      true: { token: { opacity: vars.opacity.disabled } },
    },
    unresolved: {
      true: { token: { color: vars.color.semantic.content.danger } },
    },
  },
});

/** 令牌上的文字：吃满剩余宽度、单行截断。 */
export const tokenInputLabelStyle = style({
  minWidth: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});
