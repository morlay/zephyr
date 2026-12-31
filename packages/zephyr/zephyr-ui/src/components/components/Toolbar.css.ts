// 工具栏：上游 `ui-primitives` 没有同名件，视觉自写（原 `Toolbar.module.css`）—— 按钮照上游 `Button.module.css`
// 的 `.sm` 档（28px 高、`radius.sm`、12/18、hover 底），分隔线照本包 `Separator` 的 0.5px `border.default`，外框照
// 本包输入外壳的容器档（0.5px `border.strong`、`radius.md`、`background.surface` 底）。禁用是 ui-sdk 落的
// `aria-disabled` + `data-disabled`（不是原生 disabled）。
//
// 多 part → `slotsRecipe`：slots 取 ui-sdk `toolbar` 的 part 名（root / button / separator）；变体吃 part state：
// `orientation`（根的方向；分隔线的 state 是「线往哪走」，横排工具栏里分隔线是竖线 = `vertical`）与 `disabled`。
// 悬停档在 `@media (hover: hover)` 的 selectors 里给，挡板排掉 `aria-disabled` / `data-disabled`。
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 工具栏的 part（root / button / separator）：变体 `orientation` / `disabled`。 */
export const toolbarRecipe = slotsRecipe({
  slots: ["root", "button", "separator"],
  base: {
    root: {
      display: "inline-flex",
      alignItems: "center",
      gap: vars.space["1"],
      boxSizing: "border-box",
      padding: vars.space["1"],
      border: `0.5px solid ${vars.color.semantic.border.strong}`,
      borderRadius: vars.radius.md,
      background: vars.color.semantic.background.surface,
    },
    button: {
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      gap: vars.space["1"],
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
    },
    separator: {
      flex: "none",
      boxSizing: "border-box",
      width: "1px",
      alignSelf: "stretch",
      minHeight: "16px",
      marginInline: "2px",
      background: vars.color.semantic.border.default,
    },
  },
  variants: {
    orientation: {
      vertical: {
        root: { flexDirection: "column", alignItems: "stretch" },
        button: { justifyContent: "flex-start" },
      },
      // 分隔线的 state 是「线往哪走」：横线档（竖排工具栏里的分隔线）换横条。
      horizontal: {
        separator: {
          width: "auto",
          height: "1px",
          minHeight: 0,
          marginInline: 0,
          marginBlock: "2px",
        },
      },
    },
    disabled: {
      true: {
        button: { cursor: "not-allowed", opacity: vars.opacity.disabled },
      },
    },
  },
});
