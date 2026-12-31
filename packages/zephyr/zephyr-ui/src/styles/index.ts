// 样式层出口：`@morlay/zephyr-ui/styles`。
//
// `slotsRecipe` 是 `.css.ts` 里写多 slot recipe 的入口；`createSlotsRecipe` 是它的运行时重建函数 ——
// `.css.ts` 的编译产物按 `addRecipe` 的序列化元数据从这个出口导入它（所以这个出口不能改名 / 不能删）。
export {
  createSlotsRecipe,
  slotsRecipe,
  type SlotClassNames,
  type SlotStyle,
  type SlotsCompoundVariant,
  type SlotsRecipe,
  type SlotsRecipeConfig,
  type SlotsRecipeOptions,
  type SlotsRecipeResult,
  type SlotsVariantDefinitions,
  type SlotsVariantProps,
} from "./slots-recipe.ts";
