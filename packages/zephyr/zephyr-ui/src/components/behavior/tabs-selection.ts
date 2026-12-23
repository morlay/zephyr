// tab 行的选中模型：哪一格被选中、哪一格拿 tab stop、方向键与按下落到哪一格。
// 纯函数，不碰 DOM、不碰 React；语义口径照 `@ui-sdk/core/tabs`（选中唯一、方向键跳过禁用格、
// 越界绕回、禁用的格点不动但仍在可访问性树里）。键盘与 ARIA 的真实绑定在渲染层，由
// `@ui-sdk/react/tabs` 的 parts 落成元素属性——这里只给「状态 + attrs」这一层，可脱 DOM 判。

/** 一个 tab 的身份与它能不能选。 */
export interface TabData<Value extends string = string> {
  /** 这一格的身份，也是选中的那个值。 */
  readonly value: Value;
  /** 点不动（仍可聚焦）。 */
  readonly disabled?: boolean | undefined;
}

/** 切 tab 的意图：按某一格，或方向键（上/下与 Home/End 都先落成这四类）。 */
export type TabsIntent<Value extends string = string> =
  | { readonly kind: "press"; readonly value: Value }
  | { readonly kind: "next" }
  | { readonly kind: "prev" }
  | { readonly kind: "first" }
  | { readonly kind: "last" };

/** 一格的 attrs：渲染层把它铺到元素上，选中态只从这里来。 */
export interface TabAttrs {
  readonly role: "tab";
  readonly "aria-selected": "true" | "false";
  /** roving：只有一格拿 0，其余 -1（没有选中时落在首个可用格）。 */
  readonly tabIndex: 0 | -1;
  readonly "aria-disabled"?: "true" | undefined;
}

/** 一格的 state + attrs。 */
export interface TabView<Value extends string = string> {
  readonly value: Value;
  readonly selected: boolean;
  readonly disabled: boolean;
  readonly attrs: TabAttrs;
}

/** 一组 tab 的视图模型：当前真正选中的值 + 每格的 state 与 attrs。 */
export interface TabsView<Value extends string = string> {
  readonly value: Value | null;
  readonly tabs: readonly TabView<Value>[];
}

/**
 * 这一格能不能选。
 * @param tab - tab 数据。
 * @returns 不是禁用就是能选。
 */
function usable<Value extends string>(tab: TabData<Value>): boolean {
  return tab.disabled !== true;
}

/**
 * 一组 tab 的视图模型：选中的那一格唯一（值不在清单里或那一格禁用时没有选中），
 * tab stop 落在选中格，没有选中时落在首个可用格。
 * @param tabs - 按显示顺序排的 tab。
 * @param value - 调用方给的当前值。
 * @returns 当前值与每格的 state / attrs。
 */
export function tabsViewOf<Value extends string>(
  tabs: readonly TabData<Value>[],
  value: Value | null,
): TabsView<Value> {
  const hit = tabs.find((tab) => tab.value === value && usable(tab));
  const selected = hit === undefined ? null : hit.value;
  const stop = selected ?? tabs.find(usable)?.value ?? null;
  return {
    value: selected,
    tabs: tabs.map((tab): TabView<Value> => {
      const isSelected = selected !== null && tab.value === selected;
      const disabled = !usable(tab);
      return {
        value: tab.value,
        selected: isSelected,
        disabled,
        attrs: {
          role: "tab",
          "aria-selected": isSelected ? "true" : "false",
          tabIndex: tab.value === stop ? 0 : -1,
          ...(disabled ? { "aria-disabled": "true" as const } : {}),
        },
      };
    }),
  };
}

/**
 * 意图落下后的下一个选中值：按禁用的格与清单外的不动，方向键跳过禁用格、越界绕回，
 * 全禁用或清单为空时也不动。
 * @param tabs - 按显示顺序排的 tab。
 * @param value - 调用方给的当前值。
 * @param intent - 按某一格，或方向键。
 * @returns 下一个选中值（没变时就是当前值，可能是 null）。
 */
export function tabsNextValue<Value extends string>(
  tabs: readonly TabData<Value>[],
  value: Value | null,
  intent: TabsIntent<Value>,
): Value | null {
  const current = tabsViewOf(tabs, value).value;
  if (intent.kind === "press") {
    const target = tabs.find((tab) => tab.value === intent.value);
    return target !== undefined && usable(target) ? target.value : current;
  }
  const usableTabs = tabs.filter(usable);
  if (usableTabs.length === 0) return current;
  if (intent.kind === "first") return usableTabs[0]?.value ?? current;
  if (intent.kind === "last") return usableTabs[usableTabs.length - 1]?.value ?? current;
  const at = usableTabs.findIndex((tab) => tab.value === current);
  const step = intent.kind === "next" ? 1 : -1;
  // 当前值不在可用清单里（没有选中 / 落在禁用格）：从清单的这一头开始走。
  const from = at === -1 ? (step === 1 ? -1 : usableTabs.length) : at;
  const index = (from + step + usableTabs.length) % usableTabs.length;
  return usableTabs[index]?.value ?? current;
}
