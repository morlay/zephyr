// 搜索条：列表页顶部那一条（对齐 GitHub PR 列表的搜索条形态）——「生效筛选的标签 + 输入」同一个框，
// 框外右侧可挂动作（如「筛选」按钮）。
//
// 框的外壳画在这一条上（与 `Input` 的外壳同一档），里面的输入用 `Input bare`（不重复描边）；
// 两边都画壳就会「框里套框」。`tags` 与 `children` 都没有时不画框；只有 `actions` 时也不画框。

import type { HTMLAttributes, ReactNode } from "react";
import { joinClass } from "./join-class.ts";
import { searchActionsStyle, searchBarStyle, searchBoxStyle } from "./SearchBar.css.ts";

/** 搜索条的 props。 */
export interface SearchBarProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  "children" | "className"
> {
  /** 根元素的 `data-role`（缺省 `search-bar`）。 */
  "data-role"?: string | undefined;
  /** 摆放用的额外类。 */
  className?: string | undefined;
  /** 框内的生效筛选标签（如 `FilteredTags`；可省）。 */
  tags?: ReactNode;
  /** 框里的输入（`Input bare` 一档；可省——只放标签）。 */
  children?: ReactNode;
  /** 框外的动作（可省）。 */
  actions?: ReactNode;
}

/** 是否画（`ReactNode` 里的空值：`null` / `undefined` / `false` 不画）。 */
function present(node: ReactNode): boolean {
  return node !== undefined && node !== null && node !== false;
}

/**
 * 画一条搜索条：框（标签 + 输入）与框外的动作。
 * @param props - 标签、输入、动作与根的属性（其余属性摊到根元素）。
 * @returns 搜索条元素。
 */
export function SearchBar({
  "data-role": dataRole,
  className,
  tags,
  actions,
  children,
  ...rest
}: SearchBarProps): ReactNode {
  const rootRole = dataRole ?? "search-bar";
  const hasBox = present(tags) || present(children);
  return (
    <div {...rest} data-role={rootRole} className={joinClass([searchBarStyle, className])}>
      {hasBox ? (
        <div className={searchBoxStyle} data-role="search-box">
          {tags}
          {children}
        </div>
      ) : null}
      {present(actions) ? (
        <div className={searchActionsStyle} data-role="search-actions">
          {actions}
        </div>
      ) : null}
    </div>
  );
}
