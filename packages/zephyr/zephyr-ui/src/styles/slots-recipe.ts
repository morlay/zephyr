// 多 slot recipe（Panda CSS 的 `sva` 的最小等价）：一个组件有多个 part（`slots`），每个 part 一套 recipe。
//
// 底座是 `@vanilla-extract/recipes` 的 `recipe()`：每个 slot 一个 recipe（base + variants，类名由它生成）；
// `compoundVariants`（跨 variant 的组合样式，按 slot 给）在编译期 `style()` 成类名、运行时评估后拼上 ——
// 这样「某 slot 没定义的 variant 组」不会进该 slot 的 recipe（recipe 的运行时按组查类名，组不存在会抛错）。
//
// `.css.ts` 只能导出可序列化的值：编译期 `slotsRecipe(...)` 把所有类名算成纯数据 `SlotsRecipeConfig`，
// 运行时重建函数 `createSlotsRecipe(config)` 由 VE 的 `addRecipe` 序列化（产物里是一行 `createSlotsRecipe({...})`）。
//
// 与 ui-sdk 的对应：ui-sdk 的 primitive 定义 `slots`（元素上落 `data-slot`），part 的 `className` 可以是
// `(state) => string`。所以 slots 的名字直接取 ui-sdk 的 slot 名，variants 的键直接吃 ui-sdk 的 state 字段名
// （`disabled` / `pending` / `orientation` / `invalid` / `required` / `focused` / `valid` …，boolean 变体写
// `"true"` / `"false"` 两个键），另加我们的设计变体（`size` / `variant` / `tone` / `intent` 等 props）。
// 调用处：`className={(state) => fieldRecipe(state).label}`（state 直接传进 recipe，类型安全）。
import { style, type ComplexStyleRule } from "@vanilla-extract/css";
import { addRecipe } from "@vanilla-extract/css/recipe";
import { recipe } from "@vanilla-extract/recipes";

/** 一个 slot 的样式对象（与 recipe 的 style 同形：样式规则，或已有 `style()` 生成的类名字符串）。 */
export type SlotStyle = ComplexStyleRule | string;

/** variants 的定义：变体名 → 选项名 → 各 slot 的样式（允许只写部分 slot）。 */
export type SlotsVariantDefinitions<Slots extends string> = Readonly<
  Record<string, Readonly<Record<string, Partial<Record<Slots, SlotStyle>>>>>
>;

/** `"true"` / `"false"` 两个键的 boolean 变体吃 `true` / `false`；其余选项按字面量。 */
type BooleanMap<T> = T extends "true" | "false" ? boolean : T;

/** variants 的调用参数：只允许定义过的变体名与选项（拼错 / 没定义在类型层红）。 */
export type SlotsVariantProps<Variants> = {
  [K in keyof Variants]?: BooleanMap<keyof Variants[K]> | undefined;
};

/** recipe 的返回：每个 slot 一个类名（没有样式的 slot 是空串）。 */
export type SlotsRecipeResult<Slots extends string> = Record<Slots, string>;

/** slotsRecipe 返回的函数：`xRecipe(props?)` → `Record<slot, 类名>`。 */
export type SlotsRecipe<Slots extends string, Variants> = (
  props?: SlotsVariantProps<Variants>,
) => SlotsRecipeResult<Slots>;

/** 一条组合样式：条件（跨变体组）+ 按 slot 的样式。 */
export type SlotsCompoundVariant<Slots extends string, Variants> = {
  readonly variants: { [K in keyof Variants]?: BooleanMap<keyof Variants[K]> | undefined };
  readonly style: Partial<Record<Slots, SlotStyle>>;
};

/** `slotsRecipe` 的输入。 */
export type SlotsRecipeOptions<
  Slots extends string,
  Variants extends SlotsVariantDefinitions<Slots>,
> = {
  /** slot 名（与 ui-sdk 的 slot 名一致：`root` / `label` / `description` / `error` …）。 */
  readonly slots: readonly Slots[];
  /** 每个 slot 的基础样式。 */
  readonly base?: Partial<Record<Slots, SlotStyle>>;
  /** 变体：设计变体（`size` / `variant` / `tone`）与 ui-sdk state 字段（`disabled` / `invalid` / `orientation` …）同名传。 */
  readonly variants?: Variants;
  /** 组合样式：多个变体同时取某值时给某 slot 追加的样式。 */
  readonly compoundVariants?: readonly SlotsCompoundVariant<Slots, Variants>[];
  /** 缺省变体值（没传的变体按它取）。 */
  readonly defaultVariants?: { [K in keyof Variants]?: BooleanMap<keyof Variants[K]> | undefined };
};

/** 一个 slot 的类名表（`recipe().classNames` 的数据形态）。 */
export type SlotClassNames = {
  readonly base: string;
  readonly variants: Readonly<Record<string, Readonly<Record<string, string>>>>;
};

/** 序列化后的 recipe 配置（`.css.ts` 编译产物里传给 `createSlotsRecipe` 的那份纯数据）。 */
export type SlotsRecipeConfig = {
  readonly slots: readonly string[];
  /** slot → 类名表（没有样式的 slot 不在表里）。 */
  readonly slotClassNames: Readonly<Record<string, SlotClassNames>>;
  /** 组合样式（条件值已转成选项键）。 */
  readonly compounds: readonly {
    readonly variants: Readonly<Record<string, string>>;
    readonly classes: Readonly<Record<string, string>>;
  }[];
  /** 缺省变体值（选项键形态）。 */
  readonly defaultVariants: Readonly<Record<string, string>>;
};

/** 变体的选择值 → 选项键（boolean 变体转 `"true"` / `"false"`）。 */
function optionKeyOf(value: unknown): string {
  return typeof value === "boolean" ? (value ? "true" : "false") : String(value);
}

/** 合并缺省与传入的变体选择（`undefined` 不覆盖缺省）。 */
function selectionsOf(
  defaults: Readonly<Record<string, unknown>>,
  props: Readonly<Record<string, unknown>> | undefined,
): Record<string, unknown> {
  const selections: Record<string, unknown> = { ...defaults };
  if (props === undefined) return selections;
  for (const [key, value] of Object.entries(props)) {
    if (value !== undefined) selections[key] = value;
  }
  return selections;
}

/**
 * 运行时重建：由 `.css.ts` 的编译产物调用（`addRecipe` 序列化的入口）。
 * @param config - 类名配置（`slotsRecipe` 在编译期算好的纯数据）。
 * @returns `(props?) => Record<slot, 类名>`。
 */
export function createSlotsRecipe<Slots extends string, Variants = unknown>(
  config: SlotsRecipeConfig,
): SlotsRecipe<Slots, Variants> {
  return (props?: SlotsVariantProps<Variants>): SlotsRecipeResult<Slots> => {
    const selections = selectionsOf(config.defaultVariants, props);
    const matched = config.compounds.filter((compound) =>
      Object.keys(compound.variants).every(
        (group) => optionKeyOf(selections[group]) === compound.variants[group],
      ),
    );
    const result: Record<string, string> = {};
    for (const slot of config.slots) {
      const parts: string[] = [];
      const classNames = config.slotClassNames[slot];
      if (classNames !== undefined) {
        if (classNames.base !== "") parts.push(classNames.base);
        for (const [group, options] of Object.entries(classNames.variants)) {
          const value = selections[group];
          if (value === undefined) continue;
          const className = options[optionKeyOf(value)];
          if (className !== undefined) parts.push(className);
        }
      }
      for (const compound of matched) {
        const extra = compound.classes[slot];
        if (extra !== undefined) parts.push(extra);
      }
      result[slot] = parts.join(" ");
    }
    // TS 在泛型函数体内无法把 `Record<string, string>` 收窄成 `Record<Slots, string>`（循环已遍历 `config.slots`）。
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 上面循环覆盖了 config.slots（= Slots[]）的每个 slot
    return result as SlotsRecipeResult<Slots>;
  };
}

/**
 * 定义一个多 slot recipe（Panda `sva` 的最小等价）。
 * @param options - slot 名单、各 slot 的 base / variants / compoundVariants / defaultVariants。
 * @returns `(props?) => Record<slot, 类名>`：没有样式的 slot 返回空串，defaultVariants 与 compoundVariants 生效。
 */
export function slotsRecipe<
  const Slots extends string,
  const Variants extends SlotsVariantDefinitions<Slots>,
>(options: SlotsRecipeOptions<Slots, Variants>): SlotsRecipe<Slots, Variants> {
  const slots = options.slots;
  const base: Partial<Record<Slots, SlotStyle>> = options.base ?? {};
  const variants: SlotsVariantDefinitions<Slots> = options.variants ?? {};
  const defaults: Readonly<Record<string, unknown>> = { ...options.defaultVariants };

  // 每个有样式的 slot 一个 recipe：变体组只收该 slot 真的写了样式的（组存在才查类名，组不存在 recipe 会抛错）。
  const slotClassNames: Record<string, SlotClassNames> = {};
  for (const slot of slots) {
    const slotBase = base[slot];
    const slotGroups: Record<string, Record<string, SlotStyle>> = {};
    for (const [groupName, groupOptions] of Object.entries(variants)) {
      const perSlot: Record<string, SlotStyle> = {};
      for (const [optionName, styles] of Object.entries(groupOptions)) {
        const styleOfSlot = styles[slot];
        if (styleOfSlot !== undefined) perSlot[optionName] = styleOfSlot;
      }
      if (Object.keys(perSlot).length > 0) slotGroups[groupName] = perSlot;
    }
    const groups = Object.keys(slotGroups);
    if (slotBase === undefined && groups.length === 0) continue;
    const slotDefaults: Record<string, string> = {};
    for (const group of groups) {
      const value = defaults[group];
      if (value !== undefined) slotDefaults[group] = optionKeyOf(value);
    }
    const run = recipe<Record<string, Record<string, SlotStyle>>>({
      ...(slotBase === undefined ? {} : { base: slotBase }),
      variants: slotGroups,
      defaultVariants: slotDefaults,
    });
    slotClassNames[slot] = { base: run.classNames.base, variants: run.classNames.variants };
  }

  // 组合样式：编译期成类名（`style()`），运行时按条件拼接。
  const compounds = (options.compoundVariants ?? []).map((compound) => {
    const variantKeys: Record<string, string> = {};
    for (const [group, value] of Object.entries(compound.variants)) {
      variantKeys[group] = optionKeyOf(value);
    }
    const classes: Record<string, string> = {};
    for (const slot of slots) {
      const slotStyle = compound.style[slot];
      if (slotStyle === undefined) continue;
      classes[slot] = typeof slotStyle === "string" ? slotStyle : style(slotStyle);
    }
    return { variants: variantKeys, classes };
  });

  const config: SlotsRecipeConfig = {
    slots: [...slots],
    slotClassNames,
    compounds,
    defaultVariants: Object.fromEntries(
      Object.entries(defaults).map(([group, value]) => [group, optionKeyOf(value)]),
    ),
  };
  return addRecipe(createSlotsRecipe<Slots, Variants>(config), {
    importPath: "@morlay/zephyr-ui/styles",
    importName: "createSlotsRecipe",
    args: [config],
  });
}
