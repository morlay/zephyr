// 导航菜单：一排触发器，每张面板里是一列跳转链接（disclosure 导航：按钮展开一组普通链接）。
// 展开、悬停、走位、面板进同一个视口与当前页（`aria-current`）都由 `@ui-sdk/react/navigation-menu` 绑定；
// 定位归 ui-sdk（面板是 popover + 内联 left/top，视口的 `--viewport-width` / `--viewport-height` 也是它写的）。
// 视觉在 `NavigationMenu.css.ts`：面板材质复用 `surface.css.ts` 的 `surfaceRecipe`，链接的当前页是
// `navigationMenuRecipe` 的 `current` 变体（吃 link part state）。

import type { ReactNode } from "react";
import {
  NavigationMenu as UiNavigationMenu,
  NavigationMenuContent,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
  NavigationMenuTrigger,
  NavigationMenuViewport,
} from "@ui-sdk/react/navigation-menu";
import { classes } from "../classes.ts";
import { ChevronDown } from "../icons/icons.tsx";
import {
  navigationMenuChevronStyle,
  navigationMenuLinkDescriptionStyle,
  navigationMenuLinkLabelStyle,
  navigationMenuLinksStyle,
  navigationMenuRecipe,
  navigationMenuTriggerStyle,
} from "./NavigationMenu.css.ts";
import { surfaceRecipe } from "./surface.css.ts";

/** 面板里的一条链接。 */
export interface NavigationMenuLinkData {
  /** 这条链接的稳定值。 */
  value: string;
  /** 链接文字（本地化，由渲染点给）。 */
  label: string;
  /** 要去的地方。 */
  href: string;
  /** 一行说明（可省）。 */
  description?: string | undefined;
}

/** 一个导航分组：触发器 + 面板里的链接。 */
export interface NavigationMenuSection {
  /** 这个分组的稳定值。 */
  value: string;
  /** 触发器上的文字（本地化，由渲染点给）。 */
  label: string;
  /** 面板里的链接。 */
  links: readonly NavigationMenuLinkData[];
}

export interface NavigationMenuProps {
  /** 导航的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 按显示顺序排的分组。 */
  sections: readonly NavigationMenuSection[];
  /** 当前页的地址：命中的链接挂 `aria-current=page` 并铺底色（可省）。 */
  currentHref?: string | undefined;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一条导航菜单。
 * @param props - 无障碍名、分组清单与当前页地址。
 * @returns 触发器列表与（打开时的）共享面板。
 */
export function NavigationMenu({
  label,
  sections,
  currentHref,
  className,
}: NavigationMenuProps): ReactNode {
  return (
    <UiNavigationMenu
      aria-label={label}
      data-role="navigation-menu"
      className={classes(navigationMenuRecipe().root, className)}
    >
      <NavigationMenuList className={navigationMenuRecipe().list}>
        {sections.map((section) => (
          <NavigationMenuItem
            key={section.value}
            value={section.value}
            className={navigationMenuRecipe().item}
          >
            <NavigationMenuTrigger
              data-role="navigation-menu-trigger"
              className={navigationMenuTriggerStyle}
            >
              {section.label}
              <ChevronDown
                size={14}
                strokeWidth={1.5}
                aria-hidden="true"
                className={navigationMenuChevronStyle}
              />
            </NavigationMenuTrigger>
            <NavigationMenuContent className={navigationMenuRecipe().content}>
              <ul className={navigationMenuLinksStyle}>
                {section.links.map((link) => (
                  <li key={link.value}>
                    <NavigationMenuLink
                      href={link.href}
                      current={currentHref === link.href}
                      data-role="navigation-menu-link"
                      className={(state) => navigationMenuRecipe({ current: state.current }).link}
                    >
                      <span className={navigationMenuLinkLabelStyle}>{link.label}</span>
                      {link.description === undefined ? null : (
                        <span className={navigationMenuLinkDescriptionStyle}>
                          {link.description}
                        </span>
                      )}
                    </NavigationMenuLink>
                  </li>
                ))}
              </ul>
            </NavigationMenuContent>
          </NavigationMenuItem>
        ))}
      </NavigationMenuList>
      <NavigationMenuViewport
        data-role="navigation-menu-viewport"
        className={classes(surfaceRecipe(), navigationMenuRecipe().viewport)}
      />
    </UiNavigationMenu>
  );
}
