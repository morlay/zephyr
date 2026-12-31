// 会话列表：一块 `ListGroup`（身份位 `data-role="list-group"` 由它自己带），行由 `ConversationRow` 画。
//
// 列表本身不取数、不筛：行与动作都是页面给的——这里只把行摆进分组里。
import { ListGroup } from "@morlay/zephyr-ui";
import type { ReactNode } from "react";
import type { ConversationSelection } from "./conversation-bulk-bar.tsx";
import { ConversationRow } from "./conversation-row.tsx";
import type { ConversationManagerTranslate } from "./locales.ts";
import type { ConversationRow as ConversationRowData } from "./rows-query.ts";

/** 会话列表的 props。 */
export interface ConversationListProps {
  t: ConversationManagerTranslate;
  rows: readonly ConversationRowData[];
  /** 相对时间的分母（这次取数的取样时刻）。 */
  now: number;
  /** 有动作在途（行上的动作按钮禁用）。 */
  busy: boolean;
  /** 选择（选中集与行首选择框）。 */
  selection: ConversationSelection;
  onArchive: (row: ConversationRowData) => void;
  onUnarchive: (row: ConversationRowData) => void;
  onExport: (row: ConversationRowData) => void;
  onRemove: (row: ConversationRowData) => void;
}

/**
 * 画会话列表分组。
 * @param props - 字典、行、取样时刻、在途 / 选择与四个行动作。
 * @returns 列表分组元素。
 */
export function ConversationList({
  t,
  rows,
  now,
  busy,
  selection,
  onArchive,
  onUnarchive,
  onExport,
  onRemove,
}: ConversationListProps): ReactNode {
  return (
    <ListGroup>
      {rows.map((row) => (
        <ConversationRow
          key={row.id}
          t={t}
          row={row}
          now={now}
          selected={selection.ids.has(row.id)}
          busy={busy}
          onToggleSelect={() => {
            selection.toggle(row.id);
          }}
          onArchive={() => {
            onArchive(row);
          }}
          onUnarchive={() => {
            onUnarchive(row);
          }}
          onExport={() => {
            onExport(row);
          }}
          onRemove={() => {
            onRemove(row);
          }}
        />
      ))}
    </ListGroup>
  );
}
