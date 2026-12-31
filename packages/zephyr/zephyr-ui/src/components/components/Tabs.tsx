// 视图 tab 行：选中、方向键、roving tabindex 与 `aria-selected` 的 attrs 由 `@ui-sdk/react/tabs` 的 parts 铺，
// 每格的 state（能不能点）与「下一格是谁」取自行为层的 `tabsViewOf` / `tabsNextValue`
// （`../behavior/tabs-selection.ts`，与 `Menu` 用 `menuRowsOf` 同一路）；
// 视觉照上游会话头的 tab 类（本包 `Tabs.css.ts`，出处与差异见那份样式源的注释）。

import type { ReactNode } from "react";
import {
  Tabs as UiTabs,
  TabsList as UiTabsList,
  TabsPanel as UiTabsPanel,
  TabsTab as UiTabsTab,
} from "@ui-sdk/react/tabs";
import { tabsNextValue, tabsViewOf } from "../behavior/tabs-selection.ts";
import { classes } from "../classes.ts";
import { tabsRecipe, tabsTabLabelStyle } from "./Tabs.css.ts";

/** 一格 tab 的显示面。 */
export interface TabsOption<Value extends string> {
  /** 这一格的身份，也是选中的那个值。 */
  value: Value;
  /** 本地化的格名。 */
  label: string;
  /** 点不动（仍可聚焦）。 */
  disabled?: boolean | undefined;
}

export interface TabsProps<Value extends string> {
  /** 当前选中的视图；控件完全受控。 */
  value: Value;
  /** 按显示顺序排的 tab。 */
  tabs: readonly TabsOption<Value>[];
  /** 点击或方向键请求的另一格（不会是已经选中的那一格，也不会是禁用的那一格）。 */
  onChange: (next: Value) => void;
  /** 这一行 tab 的无障碍名。 */
  label: string;
  /** 可选的面板区：业务把 `<TabsPanel value="…">` 摆在这里。 */
  children?: ReactNode;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一行视图 tab。
 * @param props - 当前视图、tab 清单、回调、无障碍名与可选的面板区。
 * @returns tab 行。
 */
export function Tabs<Value extends string>({
  value,
  tabs,
  onChange,
  label,
  children,
  className,
}: TabsProps<Value>): ReactNode {
  const view = tabsViewOf(tabs, value);
  return (
    <UiTabs
      value={value}
      onValueChange={(next) => {
        // 禁用的格与清单外的值都不动：口径在行为层，`@ui-sdk/react` 的 part 那一侧也各自挡着。
        if (next === null) return;
        const resolved = tabsNextValue(tabs, value, { kind: "press", value: next });
        if (resolved !== null && resolved !== value) onChange(resolved);
      }}
      data-role="tabs"
      className={classes(className)}
    >
      <UiTabsList className={classes(tabsRecipe().list)} aria-label={label} data-role="tablist">
        {tabs.map((tab, index) => (
          <UiTabsTab
            key={tab.value}
            value={tab.value}
            disabled={view.tabs[index]?.disabled === true}
            className={(state) =>
              classes(tabsRecipe({ selected: state.selected, disabled: state.disabled }).tab)
            }
            data-role="tab"
          >
            <span className={tabsTabLabelStyle}>{tab.label}</span>
          </UiTabsTab>
        ))}
      </UiTabsList>
      {children}
    </UiTabs>
  );
}

export interface TabsPanelProps {
  /** 这个面板属于哪一格（与 tab 的 `value` 对上）。 */
  value: string;
  /** 未选中时是否留在页面上（默认不渲染）。 */
  keepMounted?: boolean | undefined;
  children?: ReactNode;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画选中格的面板：放在 `<Tabs>` 的 children 里，只有对应的那一格选中时才出现。
 * @param props - 属于哪一格、未选中时留不留，与内容。
 * @returns 面板，或空。
 */
export function TabsPanel({ value, keepMounted, children, className }: TabsPanelProps): ReactNode {
  return (
    <UiTabsPanel
      value={value}
      keepMounted={keepMounted === true}
      data-role="tab-panel"
      className={classes(className)}
    >
      {children}
    </UiTabsPanel>
  );
}
