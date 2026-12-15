// 下拉菜单：挂在锚点上的动作清单（数据行 `items` 或组件行 `MenuItemButton` 两种写法都收）。
// 打开 / 关闭、走位与焦点、Escape 与外部点击都由 `@ui-sdk/react/menu` 绑定；
// 视觉直接吃上游 `ui-primitives` 的 `Menu.module.css`（行）与 `MenuSurface.module.css`（浮层材质），
// 差异只在 `Menu.extra.module.css`。

import { useId, useState, type ReactNode } from "react";
import uiCss from "@deepseek-ai/dsh-client-ui-primitives/src/client/Menu.module.css";
import surfaceCss from "@deepseek-ai/dsh-client-ui-primitives/src/client/MenuSurface.module.css";
import { Menu as UiMenu, MenuContent, MenuItem as UiMenuItem } from "@ui-sdk/react/menu";
import { menuRowsOf } from "../behavior/menu-entries.ts";
import { classes } from "../classes.ts";
import { IconCheckOutlineRegular } from "../icons/icons.tsx";
import extraCss from "./Menu.extra.module.css";

/** 一条数据行。 */
export interface MenuItem {
  id: string;
  label: ReactNode;
  /** 行尾的第二行说明（名称 + 说明两行行；说明折行不截断）。 */
  description?: ReactNode;
  disabled?: boolean;
  /** 破坏性动作：错误色文字与错误色悬停底。 */
  danger?: boolean;
}

/** 行与行之间的一条细线（不可选）。 */
export interface MenuSeparator {
  type: "separator";
  id: string;
}

/** 一组行上面的小标题（不可选、不可聚焦）。 */
export interface MenuLabel {
  type: "label";
  id: string;
  text: string;
}

/** 一条菜单条目：数据行、分隔线或分组标题。 */
export type MenuEntry = MenuItem | MenuSeparator | MenuLabel;

export interface MenuProps {
  /** 菜单是不是开着（由调用方持有）。 */
  open: boolean;
  /** 锚点元素（原样渲染；菜单贴着它开）。 */
  anchor: ReactNode;
  /** 数据行（可选）。 */
  items?: readonly MenuEntry[];
  /** 组件行（`MenuItemButton`），与数据行同一个键盘走位。 */
  children?: ReactNode;
  /** 数据行里标出当前选中的那一行。 */
  selectedId?: string;
  /** 数据行被选中时的回调。 */
  onSelect?: (id: string) => void;
  /** 菜单要关（Escape、外部点击、选中一行之后）。 */
  onClose?: () => void;
  /** 与锚点的对齐；缺省 `start`。 */
  align?: "start" | "end";
  /** 开在锚点的哪一侧；缺省 `bottom`。 */
  side?: "bottom" | "top";
  /** 浮层一律渲染到 body（旧调用还会传：形状兼容收下）。 */
  portal?: boolean;
  /** 锚点外壳上的额外类。 */
  className?: string | undefined;
  /** 浮层卡片上的额外类。 */
  listClassName?: string | undefined;
}

/**
 * 画一个挂在锚点上的下拉菜单。
 * @param props - 开关、锚点、条目与回调。
 * @returns 锚点外壳与（打开时的）浮层。
 */
export function Menu({
  open,
  anchor,
  items = [],
  children,
  selectedId,
  onSelect,
  onClose,
  align = "start",
  side = "bottom",
  className,
  listClassName,
}: MenuProps): ReactNode {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const rendered = menuRowsOf(items, selectedId);
  return (
    <UiMenu
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose?.();
      }}
    >
      <span ref={setAnchorEl} className={classes(uiCss.root, className)} data-role="menu-anchor">
        {anchor}
      </span>
      <MenuContent
        anchor={anchorEl}
        side={side}
        align={align}
        /* 关掉之后焦点回到锚点里的那个按钮（与上游同一件事：归还给打开它的控件）。 */
        finalFocus={() => anchorEl?.querySelector<HTMLElement>("button") ?? null}
        data-role="menu"
        className={classes(uiCss.list, surfaceCss.surface, extraCss.list, listClassName)}
      >
        <div aria-hidden="true" className={surfaceCss.material} />
        {rendered.map((row) => {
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
              data-role="menu-item"
              className={classes(
                uiCss.item,
                row.selected ? uiCss.selected : undefined,
                row.danger ? uiCss.danger : undefined,
                extraCss.row,
                row.danger ? extraCss.dangerRow : undefined,
              )}
              onSelect={() => {
                onSelect?.(row.id);
              }}
            >
              {row.description === undefined ? (
                <span className={uiCss.itemLabel}>{row.label}</span>
              ) : (
                <span className={classes(uiCss.itemLabel, extraCss.stackedLabel)}>
                  <span className={extraCss.stackedName}>{row.label}</span>
                  <span className={extraCss.stackedDescription}>{row.description}</span>
                </span>
              )}
              {row.selected ? <IconCheckOutlineRegular className={uiCss.check} /> : null}
            </UiMenuItem>
          );
        })}
        {children}
      </MenuContent>
    </UiMenu>
  );
}

export interface MenuItemButtonProps {
  /** 行上显示的文案。 */
  children: ReactNode;
  /** 行尾的第二行说明（名称 + 说明两行行；说明折行不截断）。 */
  description?: ReactNode;
  /** 这一行点不动（仍然可聚焦、可悬停）。 */
  disabled?: boolean;
  /** 为什么点不动；禁用行会把它当描述读出来、并当悬停说明显示。 */
  disabledReason?: string | undefined;
  /** 破坏性动作：错误色文字与错误色悬停底。 */
  danger?: boolean;
  /** 行的激活（点击、Enter 或焦点上的 Tab）。 */
  onSelect: () => void;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 一条组件行：放进 {@link Menu} 的子节点里。
 * @param props - 文案、可用性、理由与激活回调。
 * @returns 一条 `role="menuitem"` 的行。
 */
export function MenuItemButton({
  children,
  description,
  disabled = false,
  disabledReason,
  danger = false,
  onSelect,
  className,
}: MenuItemButtonProps): ReactNode {
  // 组件行没有数据 id：`value` 只需要在本菜单内唯一且稳定，本地生成即可。
  const value = useId();
  const reasonId = useId();
  const explained = disabled && disabledReason !== undefined;
  return (
    <>
      <UiMenuItem
        value={value}
        disabled={disabled}
        destructive={danger}
        data-role="menu-item"
        aria-describedby={explained ? reasonId : undefined}
        title={explained ? disabledReason : undefined}
        className={classes(
          uiCss.item,
          danger ? uiCss.danger : undefined,
          extraCss.row,
          danger ? extraCss.dangerRow : undefined,
          className,
        )}
        onSelect={() => {
          onSelect();
        }}
      >
        {description === undefined ? (
          <span className={uiCss.itemLabel}>{children}</span>
        ) : (
          <span className={classes(uiCss.itemLabel, extraCss.stackedLabel)}>
            <span className={extraCss.stackedName}>{children}</span>
            <span className={extraCss.stackedDescription}>{description}</span>
          </span>
        )}
      </UiMenuItem>
      {explained ? (
        <span id={reasonId} hidden>
          {disabledReason}
        </span>
      ) : null}
    </>
  );
}
