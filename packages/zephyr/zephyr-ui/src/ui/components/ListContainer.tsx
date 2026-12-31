// 列表页骨架（`PageLayout` 的搭档）：固定顶区 + 唯一滚动区 + 固定底区，**整体是一张卡片**
// （1px 描边 + 12px 圆角：顶部浅灰工具区、中间紧贴的行、底部分页条，段与段之间不空缝）。
//
// 列表类页面（上面工具行 / 批量条、中间一长条、下面分页）的骨架收在一处：顶区（`header`）与底区
// （`footer`）不随内容动，中间那层是**唯一**滚动层；状态态（空 / 加载 / 失败）在滚动区里居中。
// 页面只给「这一块是什么」（header / children 或 status / footer），不自己拼 flex / overflow——
// 几何与卡片外观在 `ListContainer.css.ts`（卡片里的 `ListGroup` 抹平外框，不成卡中卡），
// 与 `PageLayout` 的 `scroll="none"` 搭：整页不滚，滚动落在这里。

import type { HTMLAttributes, ReactNode } from "react";
import { joinClass } from "./join-class.ts";
import {
  footerStyle,
  headerStyle,
  rootStyle,
  scrollStyle,
  statusStyle,
} from "./ListContainer.css.ts";

/** 列表页骨架的 props。 */
export interface ListContainerProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  "children" | "className"
> {
  /** 根元素的 `data-role`（缺省 `list-container`；页面可以保留自己的身份位）。 */
  "data-role"?: string | undefined;
  /** 摆放用的额外类（摊到根元素）。 */
  className?: string | undefined;
  /** 固定顶区（工具行 / 批量条 / banner）：不随列表滚（可省）。 */
  header?: ReactNode;
  /** 滚动区里的状态态（空 / 加载 / 失败）：给了就只画它（居中），不画 `children`（可省）。 */
  status?: ReactNode;
  /** 固定底区（分页）：贴底（可省）。 */
  footer?: ReactNode;
  /** 滚动区内容（列表）。 */
  children?: ReactNode;
}

/** 是否画（`ReactNode` 里的空值：`null` / `undefined` / `false` 不画）。 */
function present(node: ReactNode): boolean {
  return node !== undefined && node !== null && node !== false;
}

/**
 * 列表页骨架：固定顶区、唯一滚动区（装状态态或列表）与固定底区。
 * @param props - 顶区、状态态 / 内容、底区与根的属性（其余属性摊到根元素）。
 * @returns 列表骨架元素。
 */
export function ListContainer({
  "data-role": dataRole,
  className,
  header,
  status,
  footer,
  children,
  ...rest
}: ListContainerProps): ReactNode {
  const rootRole = dataRole ?? "list-container";
  const rootClass = joinClass([rootStyle, className]);
  return (
    <div {...rest} data-role={rootRole} className={rootClass}>
      {present(header) ? (
        <div className={headerStyle} data-role="list-header">
          {header}
        </div>
      ) : null}
      <div className={scrollStyle} data-role="list-scroll">
        {present(status) ? (
          <div className={statusStyle} data-role="list-status">
            {status}
          </div>
        ) : (
          children
        )}
      </div>
      {present(footer) ? (
        <div className={footerStyle} data-role="list-footer">
          {footer}
        </div>
      ) : null}
    </div>
  );
}
