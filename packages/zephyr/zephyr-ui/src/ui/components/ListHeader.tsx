// 列表头的一行（`ListContainer` 的浅灰 `header` 槽里）：对齐 GitHub PR 列表的卡片头形态——
// 第一行两端分布：左是 `select`（全选那一格）与 `leading`（左格里的其余主内容，如统计页的维度分段控件），
// 右是 `filters`（筛选器）与 `actions`（批量动作 / 排序）；`children`（提示）另起一行。
// 两侧可以互换（会话页选中时筛选器让位给批量动作；统计页左边维度、右边筛选），行高钉在 32（`min-height`）
// 所以切换不跳。
//
// 身份位用 `data-role="list-header-row"`：`ListContainer` 的浅灰顶区已经占了 `list-header`，两者不撞。

import type { ReactNode } from "react";
import { joinClass } from "./join-class.ts";
import {
  listHeaderBodyStyle,
  listHeaderLeadingStyle,
  listHeaderRowStyle,
  listHeaderSelectStyle,
  listHeaderStyle,
  listHeaderTrailingStartStyle,
  listHeaderTrailingStyle,
} from "./ListHeader.css.ts";

/** 列表头的 props。 */
export interface ListHeaderProps {
  /** 根元素的 `data-role`（缺省 `list-header-row`）。 */
  "data-role"?: string | undefined;
  /** 摆放用的额外类。 */
  className?: string | undefined;
  /** 左格的第一格：全选那一格（如 `SelectCheckbox`；可省）。 */
  select?: ReactNode;
  /** 左格的其余主内容（排在 `select` 之后；如统计页的维度 `SegmentedControl`；可省）。 */
  leading?: ReactNode;
  /** 右侧的筛选器（如 `Filters`；可省）。 */
  filters?: ReactNode;
  /** 右侧的动作（如排序 / 视图切换；可省）。 */
  actions?: ReactNode;
  /** 另起一行的内容（批量条 / 提示；可省）。 */
  children?: ReactNode;
}

/** 是否画（`ReactNode` 里的空值：`null` / `undefined` / `false` 不画）。 */
function present(node: ReactNode): boolean {
  return node !== undefined && node !== null && node !== false;
}

/**
 * 画列表头：第一行（左全选、右筛选器与动作）与可选的第二行（批量条 / 提示）。
 * @param props - 左格、筛选器、动作、第二行与根的身份位。
 * @returns 列表头元素；四样都没给时也画一个空根（保持身份位稳定）。
 */
export function ListHeader({
  "data-role": dataRole,
  className,
  select,
  leading,
  filters,
  actions,
  children,
}: ListHeaderProps): ReactNode {
  const rootRole = dataRole ?? "list-header-row";
  const hasSelect = present(select);
  // 左格有东西（全选或 leading 任一个）时，右侧那一组贴右；左格空（整行只有筛选器）时左起。
  const hasLeading = hasSelect || present(leading);
  const hasRow = hasLeading || present(filters) || present(actions);
  const hasTrailing = present(filters) || present(actions);
  return (
    <div className={joinClass([listHeaderStyle, className])} data-role={rootRole}>
      {hasRow ? (
        <div className={listHeaderRowStyle}>
          {hasLeading ? (
            <div className={listHeaderLeadingStyle} data-role="list-header-leading">
              {present(select) ? (
                <div className={listHeaderSelectStyle} data-role="list-header-select">
                  {select}
                </div>
              ) : null}
              {leading}
            </div>
          ) : null}
          {hasTrailing ? (
            <div
              className={joinClass([
                listHeaderTrailingStyle,
                hasLeading ? undefined : listHeaderTrailingStartStyle,
              ])}
              data-role="list-header-trailing"
            >
              {filters}
              {actions}
            </div>
          ) : null}
        </div>
      ) : null}
      {present(children) ? (
        <div className={listHeaderBodyStyle} data-role="list-header-body">
          {children}
        </div>
      ) : null}
    </div>
  );
}
