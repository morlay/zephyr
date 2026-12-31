// 列表分组：一块带框的列表 + 可省的分组头（浅底小标题 + 计数）。Inbox 式分组：按工作区把条目分块，
// 组头是「这是哪一组、有几条」，组内的行自己画分隔线（`ListRow` 的顶边）。
// 不给 `title` 就没有分组头（拿不到分组维度时降级成一整块列表，不报错）。

import type { HTMLAttributes, ReactNode } from "react";
import { classes } from "../classes.ts";
import {
  listGroupBodyStyle,
  listGroupHeadStyle,
  listGroupMetaStyle,
  listGroupStyle,
  listGroupTitleStyle,
} from "./ListGroup.css.ts";

export interface ListGroupProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  "title" | "children" | "className"
> {
  /** 分组头的小标题（工作区名这类；省了就没有分组头）。 */
  title?: ReactNode;
  /** 分组头右侧的计数 / 动作。 */
  meta?: ReactNode;
  /** 摆放用的额外类。 */
  className?: string | undefined;
  children?: ReactNode;
}

/**
 * 画一块列表分组。
 * @param props - 分组头标题、行尾计数、摆放类与组内的行。
 * @returns 分组元素。
 */
export function ListGroup({
  title,
  meta,
  className,
  children,
  ...rest
}: ListGroupProps): ReactNode {
  const hasHead = title != null || meta != null;
  return (
    <div {...rest} data-role="list-group" className={classes(listGroupStyle, className)}>
      {hasHead ? (
        <div data-role="list-group-head" className={listGroupHeadStyle}>
          {title == null ? null : <span className={listGroupTitleStyle}>{title}</span>}
          {meta == null ? null : <span className={listGroupMetaStyle}>{meta}</span>}
        </div>
      ) : null}
      <div data-role="list-group-body" className={listGroupBodyStyle}>
        {children}
      </div>
    </div>
  );
}
