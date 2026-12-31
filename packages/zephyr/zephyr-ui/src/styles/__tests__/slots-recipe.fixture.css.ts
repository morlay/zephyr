// `slotsRecipe` 的测试夹具：variants 两层都覆盖（设计变体 `size` / `tone`，ui-sdk state 字段 `disabled` / `invalid`），
// compoundVariants、defaultVariants、没有样式的 slot（`empty`）。
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../slots-recipe.ts";

/** 测试用 recipe。 */
export const demoRecipe = slotsRecipe({
  slots: ["root", "label", "description", "empty"],
  base: {
    root: { display: "flex", flexDirection: "column" },
    label: { color: vars.color.semantic.content.primary },
    description: { color: vars.color.semantic.content.tertiary },
  },
  variants: {
    size: {
      sm: { label: { fontSize: vars.typography.fontSize.sm } },
      lg: { label: { fontSize: vars.typography.fontSize.lg } },
    },
    tone: {
      danger: { label: { color: vars.color.semantic.content.danger } },
    },
    disabled: {
      true: { root: { opacity: vars.opacity.disabled } },
    },
    invalid: {
      true: { label: { color: vars.color.semantic.content.danger } },
    },
  },
  compoundVariants: [
    {
      variants: { size: "sm", tone: "danger" },
      style: {
        root: { gap: vars.space["1"] },
        description: { color: vars.color.semantic.content.danger },
      },
    },
  ],
  defaultVariants: { size: "sm" },
});
