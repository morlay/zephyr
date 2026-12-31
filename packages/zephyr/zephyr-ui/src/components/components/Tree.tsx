// 文件树 / 层级树：可展开折叠的行，一个 tab 停点、方向键在行间移动。
// 展开 / 收起、选中、层级（`aria-level` / `--tree-level`）、roving tabindex 与读屏播报都由
// `@ui-sdk/react/tree` 绑定；行是递归渲染的 `TreeItem`，树本身拿同一份 `items` 建集合。
// 视觉自写（上游 `ui-primitives` 没有同名件）：行照上游 `Menu.module.css` 的行档
// （34px 起高、6 8 内距、`--dsw-radius-md`、13/20），缩进靠 `TreeGroup` 的内距（不用 JS 算层级），
// 展开箭头是 `IconChevronRightOutlineRegular`（展开时旋转 90°）。

import type { ReactNode } from "react";
import {
  Tree as UiTree,
  TreeGroup,
  TreeItem,
  TreeItemIndicator,
  TreeItemLabel,
} from "@ui-sdk/react/tree";
import type { TreeItemData } from "@ui-sdk/react/tree";
import { classes } from "../classes.ts";
import { IconChevronRightOutlineRegular } from "../icons/icons.tsx";
import { treeRecipe, treeSpacerStyle, treeTextStyle } from "./Tree.css.ts";

/** 树里的一行（有 `children` 的就是分支）。 */
export interface TreeNode {
  /** 这一行的稳定值。 */
  value: string;
  /** 行上的文字（本地化，由渲染点给）。 */
  label: string;
  /** 分支的子行（可省）。 */
  children?: readonly TreeNode[] | undefined;
  /** 这一行是否点不动。 */
  disabled?: boolean | undefined;
}

export interface TreeProps {
  /** 树的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 树的全部行（含折叠着的分支）。 */
  items: readonly TreeNode[];
  /** 展开着的分支值；控件完全受控。 */
  expanded?: readonly string[] | undefined;
  /** 请求的展开集合。 */
  onExpandedChange?: (next: readonly string[]) => void;
  /** 当前选中的行；`null` 表示没选。控件完全受控。 */
  value?: string | null | undefined;
  /** 请求的选中项。 */
  onValueChange?: (next: string | null) => void;
  /** 是否拒绝整棵树的输入。 */
  disabled?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 本包的行数据落成 ui-sdk 的行数据（`readonly` 数组转成它要的可变数组）。
 * @param items - 本包的行数据。
 * @returns ui-sdk 的行数据。
 */
function treeDataOf(items: readonly TreeNode[]): TreeItemData[] {
  return items.map((item) => ({
    value: item.value,
    label: item.label,
    ...(item.children === undefined ? {} : { children: treeDataOf(item.children) }),
    ...(item.disabled === undefined ? {} : { disabled: item.disabled }),
  }));
}

/**
 * 递归画行：有子行的行带展开箭头，子行放在 `TreeGroup` 里（缩进由它的内距给）。
 * @param props - 这一层的行。
 * @returns 行清单。
 */
function Rows({ items }: { items: readonly TreeNode[] }): ReactNode {
  return items.map((item) => (
    <TreeItem
      key={item.value}
      value={item.value}
      disabled={item.disabled === true}
      data-role="tree-item"
      data-value={item.value}
      className={(state) => classes(treeRecipe(state).item)}
    >
      <TreeItemLabel className={(state) => classes(treeRecipe(state).label)}>
        {item.children === undefined ? (
          <span aria-hidden="true" className={treeSpacerStyle} />
        ) : (
          <TreeItemIndicator className={(state) => classes(treeRecipe(state).indicator)}>
            <IconChevronRightOutlineRegular size={12} />
          </TreeItemIndicator>
        )}
        <span className={treeTextStyle}>{item.label}</span>
      </TreeItemLabel>
      {item.children === undefined ? null : (
        <TreeGroup className={(state) => classes(treeRecipe(state).group)}>
          <Rows items={item.children} />
        </TreeGroup>
      )}
    </TreeItem>
  ));
}

/**
 * 画一棵树。
 * @param props - 无障碍名、行清单、展开 / 选中状态与回调。
 * @returns 树（可展开折叠的行）。
 */
export function Tree({
  label,
  items,
  expanded,
  onExpandedChange,
  value,
  onValueChange,
  disabled = false,
  className,
}: TreeProps): ReactNode {
  return (
    <UiTree
      aria-label={label}
      items={treeDataOf(items)}
      disabled={disabled}
      {...(expanded === undefined ? {} : { expanded: [...expanded] })}
      {...(onExpandedChange === undefined
        ? {}
        : {
            onExpandedChange: (next) => {
              onExpandedChange(next);
            },
          })}
      {...(value === undefined ? {} : { value })}
      {...(onValueChange === undefined
        ? {}
        : {
            onValueChange: (next) => {
              onValueChange(typeof next === "string" ? next : null);
            },
          })}
      data-role="tree"
      className={(state) => classes(treeRecipe(state).root, className)}
    >
      <Rows items={items} />
    </UiTree>
  );
}
