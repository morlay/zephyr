// 指令面板：ui-sdk `command` 的多 part 样式（slots = root / input / list / item / empty / shortcut）——
// 视觉自写（原 `Command.module.css`）：卡片与行照上游 `Menu.module.css` 的 `.list` / `.item` / `.shortcut`
// （4px 内距、`radius.lg`、34px 行高、8/8 内距、13/20、`radius.md`、hover 底、11/16 快捷键档），
// 搜索框照 `SearchField.module.css` 的底边分隔（0.5px `border.default`）；行文字复用 `Menu.css.ts` 的
// `menuItemLabelStyle`（单行截断）。
// 变体吃 ui-sdk `command` 的 item part state：`highlighted` / `disabled` / `pending`（动作在跑落
// `data-pending`，上游 0.6 统一到 our 0.4 档）。
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

/** 悬停档的挡板：禁用（`aria-disabled`）时伪类仍会命中。 */
const liveGate = ":not([aria-disabled='true'])";

/** 指令面板的 part：变体 `highlighted` / `disabled` / `pending` 吃 ui-sdk `command` 的 item part state。 */
export const commandRecipe = slotsRecipe({
  slots: ["root", "input", "list", "item", "empty", "shortcut"],
  base: {
    root: {
      boxSizing: "border-box",
      display: "flex",
      flexDirection: "column",
      gap: 0,
      minWidth: 0,
      padding: vars.space["1"],
      border: `0.5px solid ${vars.color.semantic.border.default}`,
      borderRadius: vars.radius.lg,
      background: vars.color.semantic.background.surface,
    },
    // 搜索框：占满一行、底边一条分隔（照 SearchField 的底边档，高度与行同高）。
    input: {
      flex: "none",
      boxSizing: "border-box",
      width: "100%",
      height: "34px",
      margin: 0,
      paddingBlock: 0,
      paddingInline: vars.space["2"],
      border: "none",
      borderBlockEnd: `0.5px solid ${vars.color.semantic.border.default}`,
      outline: "none",
      background: "transparent",
      fontFamily: "inherit",
      fontSize: vars.typography.fontSize.md,
      lineHeight: vars.typography.lineHeight.lg,
      color: vars.color.semantic.content.primary,
      selectors: {
        "&::placeholder": { color: vars.color.semantic.content.tertiary },
      },
    },
    list: {
      display: "flex",
      flexDirection: "column",
      gap: 0,
      minHeight: 0,
      marginTop: vars.space["1"],
      overflowY: "auto",
      maxHeight: "280px",
    },
    item: {
      boxSizing: "border-box",
      display: "flex",
      alignItems: "center",
      gap: vars.space["2"],
      width: "100%",
      minHeight: "34px",
      paddingBlock: vars.space["2"],
      paddingInline: vars.space["2"],
      border: "none",
      borderRadius: vars.radius.md,
      background: "transparent",
      color: vars.color.semantic.content.primary,
      fontFamily: "inherit",
      fontSize: vars.typography.fontSize.md,
      lineHeight: vars.typography.lineHeight.lg,
      textAlign: "left",
      cursor: "pointer",
      "@media": {
        "(hover: hover)": {
          selectors: {
            [`&:hover${liveGate}`]: { background: vars.color.semantic.background.neutral.hover },
          },
        },
      },
    },
    empty: {
      paddingBlock: vars.space["2"],
      paddingInline: vars.space["2"],
      fontSize: vars.typography.fontSize.md,
      lineHeight: vars.typography.lineHeight.lg,
      color: vars.color.semantic.content.tertiary,
    },
    // 行尾的快捷键：照上游 `.shortcut`（11/16、三级字色）。
    shortcut: {
      flex: "none",
      marginInlineStart: "auto",
      color: vars.color.semantic.content.tertiary,
      fontSize: vars.typography.fontSize.xs,
      lineHeight: vars.typography.lineHeight.xs,
    },
  },
  variants: {
    highlighted: { true: { item: { background: vars.color.semantic.background.neutral.hover } } },
    disabled: { true: { item: { cursor: "not-allowed", opacity: vars.opacity.disabled } } },
    pending: { true: { item: { cursor: "progress", opacity: vars.opacity.disabled } } },
  },
});
