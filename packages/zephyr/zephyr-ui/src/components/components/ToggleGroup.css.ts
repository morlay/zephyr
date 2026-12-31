// 可选中胶囊组：上游 `ui-primitives` 没有同名片，原 `ToggleGroup.module.css` 迁进来 —— 这里只写组的排版（一排 /
// 一列与 4px 缝），胶囊本体的视觉在 `pill.css.ts`（与独立 `Toggle` 同一份）。
//
// variants 吃 ui-sdk `toggle-group` 的 part state：`orientation`（horizontal / vertical）。
import { recipe } from "@vanilla-extract/recipes";
import { vars } from "../../theme/tokens.ts";

/** 胶囊组 recipe：ui-sdk `toggle-group` 的 state `orientation`。 */
export const toggleGroupRecipe = recipe({
  base: {
    display: "inline-flex",
    alignItems: "center",
    gap: vars.space["1"],
    minWidth: 0,
  },
  variants: {
    orientation: {
      horizontal: {},
      vertical: { flexDirection: "column", alignItems: "flex-start" },
    },
  },
});
