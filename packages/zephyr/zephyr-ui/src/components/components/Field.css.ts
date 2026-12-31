// 字段：多 slot recipe（`slotsRecipe`）—— slots 与 ui-sdk `field` 的 part 同名（root / label / description / error；
// `control` 槽是我们的控件组件自己管，不在这里）。
//
// 变体两层：
//   · ui-sdk state（`invalid` / `disabled` / `focused` / `required` / `valid` 等字段名直接当变体名）：这里用 `invalid`，
//     无效时标签与描述 / 错误文案的语义色、以及控件外壳的错误边；
//   · 设计变体（我们的 props）：暂无（Field 只有一种密度）。
//
// 视觉（照上游 `ConfigField.module.css` 的字号 / 颜色档）：标签 13/20/500 主字色、说明 12/18 三级字色、
// 错误 12/18 错误色；列内缝取 `space.2`（8px 刻度；上游设置页 .field 的 6px 缝按我们的 4px 刻度取整）。
import { globalStyle, style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";
import { slotsRecipe } from "../../styles/slots-recipe.ts";

// 字段无效时控件外壳换错误边：外壳是调用方传的任意控件组件（不在 Field 的 part 系统里），ui-sdk 只把
// `aria-invalid` 写到控件自身 —— 外壳上色只能按「字段无效（recipe 的 `invalid` state 变体）+ 外壳里有
// aria-invalid 的控件」定位。这里用 `:has` 写在钩子类上（VE 的 selectors 只允许指向本类，后代选择器走
// `globalStyle`）；这是**过渡**：阶段 B 控件组件自己读 field state、落 part 类名之后可去掉。
const invalidShell = style({});
globalStyle(
  `${invalidShell} :where([data-slot="input-group"], [data-slot="number-input-group"], [data-slot="password-input"]):has([aria-invalid="true"])`,
  { borderColor: vars.color.semantic.border.danger },
);
globalStyle(`${invalidShell} textarea[aria-invalid="true"]`, {
  borderColor: vars.color.semantic.border.danger,
});

/** 字段 recipe：`invalid` 吃 ui-sdk `FieldState.invalid`（true 时标签换成错误色、控件外壳换错误边）。 */
export const fieldRecipe = slotsRecipe({
  slots: ["root", "label", "description", "error"],
  base: {
    root: {
      display: "flex",
      flexDirection: "column",
      gap: vars.space["2"],
      minWidth: 0,
    },
    label: {
      color: vars.color.semantic.content.primary,
      fontSize: vars.typography.fontSize.md,
      lineHeight: vars.typography.lineHeight.lg,
      fontWeight: vars.typography.fontWeight.medium,
    },
    description: {
      margin: 0,
      color: vars.color.semantic.content.tertiary,
      fontSize: vars.typography.fontSize.sm,
      lineHeight: vars.typography.lineHeight.md,
    },
    error: {
      color: vars.color.semantic.content.danger,
      fontSize: vars.typography.fontSize.sm,
      lineHeight: vars.typography.lineHeight.md,
    },
  },
  variants: {
    invalid: {
      true: {
        root: invalidShell,
        label: { color: vars.color.semantic.content.danger },
      },
    },
  },
});
