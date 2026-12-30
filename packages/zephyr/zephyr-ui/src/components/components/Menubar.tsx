// 菜单栏：一排菜单（桌面应用的那一条），一个 tab 停点、方向键在菜单之间与打开的面板之间移动。
// 每个 `Menu`（`@ui-sdk/react/menu`）自动加入它外层的 `Menubar`（`@ui-sdk/react/menubar`）；打开 / 关闭、
// 走位、Escape 与焦点归 ui-sdk，浮层定位也归 ui-sdk（popover + 内联坐标）。
// 视觉：行与卡片直接吃上游 `Menu.module.css`（行 / 分隔线 / 分组标题）与 `MenuSurface.module.css`
// （浮层材质），差异复用 `Menu.extra.module.css`（与本包 `Menu` 同一做法）；本文件只写菜单栏外框与触发器
// （`Menubar.module.css`）。数据行沿用 `Menu` 的 `MenuEntry`。

import type { ReactNode } from "react";
import uiCss from "@deepseek-ai/dsh-client-ui-primitives/src/client/Menu.module.css";
import surfaceCss from "@deepseek-ai/dsh-client-ui-primitives/src/client/MenuSurface.module.css";
import { Menubar as UiMenubar } from "@ui-sdk/react/menubar";
import {
  Menu as UiMenu,
  MenuContent,
  MenuItem as UiMenuItem,
  MenuTrigger,
} from "@ui-sdk/react/menu";
import { menuRowsOf } from "../behavior/menu-entries.ts";
import { classes } from "../classes.ts";
import { IconCheckOutlineRegular } from "../icons/icons.tsx";
import menuExtraCss from "./Menu.extra.module.css";
import css from "./Menubar.module.css";
import type { MenuEntry } from "./Menu.tsx";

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
      className={classes(css.root, className)}
    >
      {menus.map((menu) => (
        <UiMenu key={menu.value}>
          <MenuTrigger
            disabled={menu.disabled === true}
            data-role="menubar-trigger"
            data-value={menu.value}
            className={classes(css.trigger)}
          >
            {menu.label}
          </MenuTrigger>
          <MenuContent
            data-role="menubar-menu"
            className={classes(uiCss.list, surfaceCss.surface, menuExtraCss.list)}
          >
            <div aria-hidden="true" className={surfaceCss.material} />
            {menuRowsOf(menu.items, selectedId).map((row) => {
              if (row.kind === "separator") {
                return <div key={row.id} role="separator" className={uiCss.separator} />;
              }
              if (row.kind === "label") {
                return (
                  <div key={row.id} role="presentation" className={uiCss.label}>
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
                  className={classes(
                    uiCss.item,
                    row.selected ? uiCss.selected : undefined,
                    row.danger ? uiCss.danger : undefined,
                    menuExtraCss.row,
                    row.danger ? menuExtraCss.dangerRow : undefined,
                  )}
                  onSelect={() => {
                    onSelect?.(row.id);
                  }}
                >
                  <span className={uiCss.itemLabel}>{row.label}</span>
                  {row.selected ? <IconCheckOutlineRegular className={uiCss.check} /> : null}
                </UiMenuItem>
              );
            })}
          </MenuContent>
        </UiMenu>
      ))}
    </UiMenubar>
  );
}
