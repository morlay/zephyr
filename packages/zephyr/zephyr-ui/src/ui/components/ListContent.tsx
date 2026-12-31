// 卡片内的内容区（`ListContainer` 的 `children`）：列表行 / 分组 / 状态都在它里面，行紧贴（`gap: 0`），
// 行间线由行或分组自己画。它自己不带内距、底色与描边（那些是卡片与顶区 / 底区的事）。

import type { HTMLAttributes, ReactNode } from "react";
import { joinClass } from "./join-class.ts";
import { listContentStyle } from "./ListContent.css.ts";

/** 卡片内容区的 props。 */
export interface ListContentProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  "children" | "className"
> {
  /** 根元素的 `data-role`（缺省 `list-content`）。 */
  "data-role"?: string | undefined;
  /** 摆放用的额外类。 */
  className?: string | undefined;
  /** 内容（行 / 分组 / 状态）。 */
  children?: ReactNode;
}

/**
 * 画卡片内的内容区（竖列、行紧贴、吃高度）。
 * @param props - 内容与根的属性（其余属性摊到根元素）。
 * @returns 内容区元素。
 */
export function ListContent({
  "data-role": dataRole,
  className,
  children,
  ...rest
}: ListContentProps): ReactNode {
  return (
    <div
      {...rest}
      data-role={dataRole ?? "list-content"}
      className={joinClass([listContentStyle, className])}
    >
      {children}
    </div>
  );
}
