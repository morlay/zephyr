// 导航菜单：一排触发器，每张面板里是一列跳转链接（disclosure 导航：按钮展开一组普通链接）。
// 展开、悬停、走位、面板进同一个视口与当前页（`aria-current`）都由 `@ui-sdk/react/navigation-menu` 绑定；
// 定位归 ui-sdk（面板是 popover + 内联 left/top，视口的 `--viewport-width` / `--viewport-height` 也是它写的）。
// 视觉自写（上游 `ui-primitives` 没有同名件）：面板材质复用上游 `MenuSurface.module.css` 的 `.surface`
// （圆角 `--dsw-radius-lg`）与菜单材质 token（`--dsw-menu-surface-fill` / `--dsw-menu-backdrop-filter`，
// 与 Menu / Select 同一份），触发器照本包 `Pagination` 的方按钮档（28px、`--dsw-radius-sm`、hover 底），
// 面板里的链接照上游 `Menu.module.css` 的行档（6 8 内距、`--dsw-radius-md`、13/20）。

import type { ReactNode } from "react";
import surfaceCss from "@deepseek-ai/dsh-client-ui-primitives/src/client/MenuSurface.module.css";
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
import { IconChevronDownOutlineRegular } from "../icons/icons.tsx";
import css from "./NavigationMenu.module.css";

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
      className={classes(css.root, className)}
    >
      <NavigationMenuList className={classes(css.list)}>
        {sections.map((section) => (
          <NavigationMenuItem
            key={section.value}
            value={section.value}
            className={classes(css.item)}
          >
            <NavigationMenuTrigger
              data-role="navigation-menu-trigger"
              className={classes(css.trigger)}
            >
              {section.label}
              <IconChevronDownOutlineRegular size={14} className={classes(css.chevron)} />
            </NavigationMenuTrigger>
            <NavigationMenuContent className={classes(css.content)}>
              <ul className={classes(css.links)}>
                {section.links.map((link) => (
                  <li key={link.value}>
                    <NavigationMenuLink
                      href={link.href}
                      current={currentHref === link.href}
                      data-role="navigation-menu-link"
                      className={classes(css.link)}
                    >
                      <span className={classes(css.linkLabel)}>{link.label}</span>
                      {link.description === undefined ? null : (
                        <span className={classes(css.linkDescription)}>{link.description}</span>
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
        className={classes(surfaceCss.surface, css.viewport)}
      />
    </UiNavigationMenu>
  );
}
