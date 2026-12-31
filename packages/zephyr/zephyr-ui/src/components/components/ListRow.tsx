// 列表行：行头（行首标记 + 标题 / 摘要 + 行尾副文案）与可展开的正文（Gmail / GitHub inbox 那一行）。
// 可展开时行头是按钮（`@ui-sdk/react/button`：回车与空格的按下意图、`aria-expanded`），与 `ListRowButton` 同一路；
// 展开与否由调用方持有（业务状态不进控件），正文只在展开时渲染。
// 未读 / 选中只读 `data-unread` / `data-selected`，视觉在 `ListRow.css.ts`（纯 `style()` 常量 + 属性选择器）。

import type { ReactNode } from "react";
import { Button as UiButton } from "@ui-sdk/react/button";
import { classes } from "../classes.ts";
import {
  listRowBodyStyle,
  listRowDotStyle,
  listRowHeadButtonStyle,
  listRowHeadStaticStyle,
  listRowHeadStyle,
  listRowLeadingStyle,
  listRowMainStyle,
  listRowMetaStyle,
  listRowStyle,
  listRowSummaryStyle,
  listRowTitleStyle,
} from "./ListRow.css.ts";
import { StateDot } from "./StateDot.tsx";

export interface ListRowProps {
  /** 行的身份（落 `data-item`，供样式 / 测试 / 自动化定位）。 */
  itemId?: string | undefined;
  /** 行首槽（图标、头像）。缺省且 `unread` 时画一个未读圆点。 */
  leading?: ReactNode;
  /** 标题（第一行）。 */
  title: ReactNode;
  /** 摘要（第二行；可省）。 */
  summary?: ReactNode;
  /** 行尾槽（时间、会话、状态标签）。 */
  meta?: ReactNode;
  /** 未读：左侧圆点 + 标题加粗。 */
  unread?: boolean;
  /** 选中态（当前看的那一条）。 */
  selected?: boolean;
  /** 可展开：行头是按钮，正文只在 `expanded` 时渲染。 */
  expandable?: boolean;
  /** 展开着没有（`expandable` 时生效）。 */
  expanded?: boolean;
  /** 点行头或键盘触发的展开切换（`expandable` 时生效）。 */
  onToggle?: (() => void) | undefined;
  /** 摆放用的额外类。 */
  className?: string | undefined;
  /** 正文（展开后显示的内容）。 */
  children?: ReactNode;
}

/**
 * 画一条列表行。
 * @param props - 三槽内容、未读 / 选中 / 展开态与正文。
 * @returns 列表行元素。
 */
export function ListRow({
  itemId,
  leading,
  title,
  summary,
  meta,
  unread = false,
  selected = false,
  expandable = false,
  expanded = false,
  onToggle,
  className,
  children,
}: ListRowProps): ReactNode {
  // 未读的点与侧栏「待回答」同一个（`StateDot` 的 `warning` 档：琥珀黄），尺寸与颜色都在它那儿。
  const glyph =
    leading ??
    (unread ? (
      <span data-role="unread-dot" className={listRowDotStyle}>
        <StateDot state="warning" />
      </span>
    ) : null);
  const head = (
    <>
      {glyph == null ? null : <span className={listRowLeadingStyle}>{glyph}</span>}
      <span className={listRowMainStyle}>
        <span className={listRowTitleStyle}>{title}</span>
        {summary == null ? null : <span className={listRowSummaryStyle}>{summary}</span>}
      </span>
      {meta == null ? null : <span className={listRowMetaStyle}>{meta}</span>}
    </>
  );
  return (
    <div
      data-role="list-row"
      data-item={itemId}
      data-unread={unread ? "true" : "false"}
      data-selected={selected ? "true" : "false"}
      data-expanded={expandable ? (expanded ? "true" : "false") : undefined}
      className={classes(listRowStyle, className)}
    >
      {expandable ? (
        <UiButton
          data-role="list-row-head"
          aria-expanded={expanded}
          className={classes(listRowHeadStyle, listRowHeadButtonStyle)}
          {...(onToggle === undefined ? {} : { onClick: onToggle })}
        >
          {head}
        </UiButton>
      ) : (
        <div
          data-role="list-row-head"
          className={classes(listRowHeadStyle, listRowHeadStaticStyle)}
        >
          {head}
        </div>
      )}
      {expandable && !expanded ? null : (
        <div data-role="list-row-body" className={listRowBodyStyle}>
          {children}
        </div>
      )}
    </div>
  );
}
