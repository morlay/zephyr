// 列表框：ui-sdk `listbox` 的根 recipe —— 卡片（4px 内距、`radius.lg`、0.5px `border.default` 描边、
// `background.surface` 底、320px 上限），禁用档吃根 part state `disabled`（`opacity.disabled`）。
// 行与行文字 / 勾复用 `Menu.css.ts` 的 `menuItemRecipe` / `menuItemLabelStyle` / `menuCheckStyle`
// （视觉自写，原 `Listbox.module.css`；行照上游 `Menu.module.css` 的 `.item`：34px 起高、13/20、`radius.md`、
// hover 底、禁用 0.4，行尾勾 14px 方盒）。
import { recipe } from "@vanilla-extract/recipes";
import { vars } from "../../theme/tokens.ts";

/** 列表框卡片：ui-sdk `listbox` 的根 part state `disabled`。 */
export const listboxRecipe = recipe({
  base: {
    boxSizing: "border-box",
    display: "flex",
    flexDirection: "column",
    gap: 0,
    minWidth: 0,
    padding: vars.space["1"],
    border: `0.5px solid ${vars.color.semantic.border.default}`,
    borderRadius: vars.radius.lg,
    background: vars.color.semantic.background.surface,
    maxHeight: "320px",
    overflowY: "auto",
  },
  variants: {
    // 整表禁用（ui-sdk 落 `aria-disabled` + `data-disabled`）：上游 0.5 统一到 our 0.4 档。
    disabled: { true: { opacity: vars.opacity.disabled } },
  },
});
