// 菜单栏：一排菜单（桌面应用的那一条），一个 tab 停点、方向键在菜单之间与打开的面板之间移动。
// 每个 `Menu`（`@ui-sdk/react/menu`）自动加入它外层的 `Menubar`（`@ui-sdk/react/menubar`）；打开 / 关闭、
// 走位、Escape 与焦点归 ui-sdk，浮层定位也归 ui-sdk（popover + 内联坐标）。
// 视觉：行与卡片复用 `Menu.css.ts`（与本包 `Menu` 同一份）与 `surface.css.ts`（浮层材质）；菜单栏外框与触发器是
// `Menubar.css.ts` 的两个 recipe（`orientation` 吃 ui-sdk `menubar` 的 part state，触发器的 `open` / `disabled`
// 吃 `menu` 的 trigger part state）。数据行沿用 `Menu` 的 `MenuEntry`。

import type { ReactNode } from "react";
import { Menubar as UiMenubar } from "@ui-sdk/react/menubar";
import {
  Menu as UiMenu,
  MenuContent,
  MenuItem as UiMenuItem,
  MenuTrigger,
} from "@ui-sdk/react/menu";
import { menuRowsOf } from "../behavior/menu-entries.ts";
import { classes } from "../classes.ts";
import { Check } from "../icons/icons.tsx";
import {
  menuCheckStyle,
  menuGroupLabelStyle,
  menuItemLabelStyle,
  menuItemRecipe,
  menuListStyle,
  menuSeparatorStyle,
} from "./Menu.css.ts";
import { menubarRecipe, menubarTriggerRecipe } from "./Menubar.css.ts";
import type { MenuEntry } from "./Menu.tsx";
import { surfaceMaterialStyle, surfaceRecipe } from "./surface.css.ts";

/** 菜单栏上的一只菜单。 */
export interface MenubarMenu {
  /** 这只菜单的稳定值。 */
  value: string;
  /** 触发器上的文字（本地化，由渲染点给）。 */
  label: string;
  /** 面板里的条目（行 / 分隔线 / 分组标题）。 */
  items: readonly MenuEntry[];
  /** 这只菜单是否点不开。 */
  disabled?: boolean | undefined;
}

export interface MenubarProps {
  /** 菜单栏的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 按显示顺序排的菜单。 */
  menus: readonly MenubarMenu[];
  /** 横排 / 竖排；缺省横排。 */
  orientation?: "horizontal" | "vertical";
  /** 是否拒绝整条菜单栏的输入。 */
  disabled?: boolean;
  /** 当前选中的条目 id：命中就画行尾的勾。 */
  selectedId?: string | undefined;
  /** 某个条目被选中。 */
  onSelect?: (id: string) => void;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一条菜单栏。
 * @param props - 无障碍名、菜单清单、方向、选中项与回调。
 * @returns 菜单栏（每只菜单一个触发器与（打开时的）浮层）。
 */
export function Menubar({
  label,
  menus,
  orientation = "horizontal",
  disabled = false,
  selectedId,
  onSelect,
  className,
}: MenubarProps): ReactNode {
  return (
    <UiMenubar
      aria-label={label}
      orientation={orientation}
      disabled={disabled}
      data-role="menubar"
      className={(state) => classes(menubarRecipe({ orientation: state.orientation }), className)}
    >
      {menus.map((menu) => (
        <UiMenu key={menu.value}>
          <MenuTrigger
            disabled={menu.disabled === true}
            data-role="menubar-trigger"
            data-value={menu.value}
            className={(state) =>
              classes(menubarTriggerRecipe({ open: state.open, disabled: state.disabled }))
            }
          >
            {menu.label}
          </MenuTrigger>
          <MenuContent data-role="menubar-menu" className={classes(menuListStyle, surfaceRecipe())}>
            <div aria-hidden="true" className={surfaceMaterialStyle} />
            {menuRowsOf(menu.items, selectedId).map((row) => {
              if (row.kind === "separator") {
                return <div key={row.id} role="separator" className={menuSeparatorStyle} />;
              }
              if (row.kind === "label") {
                return (
                  <div key={row.id} role="presentation" className={menuGroupLabelStyle}>
                    {row.text}
                  </div>
                );
              }
              return (
                <UiMenuItem
                  key={row.id}
                  value={row.id}
                  disabled={row.disabled}
                  destructive={row.danger}
                  data-role="menubar-item"
                  data-value={row.id}
                  className={(state) =>
                    classes(
                      menuItemRecipe({
                        highlighted: state.highlighted,
                        disabled: state.disabled,
                        pending: state.pending,
                        tone: row.danger ? "danger" : undefined,
                      }),
                    )
                  }
                  onSelect={() => {
                    onSelect?.(row.id);
                  }}
                >
                  <span className={menuItemLabelStyle}>{row.label}</span>
                  {row.selected ? (
                    <Check
                      size={16}
                      strokeWidth={1.5}
                      aria-hidden="true"
                      className={menuCheckStyle}
                    />
                  ) : null}
                </UiMenuItem>
              );
            })}
          </MenuContent>
        </UiMenu>
      ))}
    </UiMenubar>
  );
}
