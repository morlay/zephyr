// 分隔线：recipe（单 slot；variants 键 = ui-sdk `separator` 的 state 字段 `orientation`）。
//
// 没有上游同名件，视觉自写 —— 线是 0.5px 的 `border.default`（= 上游 `--dsw-alias-border-l2`：设置表单的行间分隔与
// 搜索框底边都用它；语义上「控件边框」档）。水平线只画一条上边（元素本身零高），竖线只画一条左边（零宽）。
// `decorative` 只改 role，视觉不变。
//
// 与 ui-sdk 对应：`separator` 的 root part state = `{ orientation }`，元素的 `className` 可以是
// `(state) => string` —— TSX 直接 `separatorRecipe(state)`（不必自己再传 orientation）。
import { recipe } from "@vanilla-extract/recipes";
import { vars } from "../../theme/tokens.ts";

/** 分隔线 recipe：`orientation`（水平 / 竖直）决定画哪条边。 */
export const separatorRecipe = recipe({
  base: { flex: "none", border: 0 },
  variants: {
    orientation: {
      horizontal: {
        width: "100%",
        borderBlockStart: `0.5px solid ${vars.color.semantic.border.default}`,
      },
      vertical: {
        alignSelf: "stretch",
        minHeight: vars.space["4"],
        borderInlineStart: `0.5px solid ${vars.color.semantic.border.default}`,
      },
    },
  },
  defaultVariants: { orientation: "horizontal" },
});
