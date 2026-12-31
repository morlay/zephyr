// 会话行：行首选择框 + 标题（带归档 / 子代理标记）+ 摘要（工作区 · 多久以前）+ 行末三个动作。
//
// 行头三槽归 `ListRow`，这里只填槽；行上的动作（归档 / 导出 / 删除）是**方形的 icon 按钮**（`IconButton`，
// 无障碍名保留带标题的那一句），行 hover / 聚焦时才显（`rowActionsStyle`）。动作由页面实现（失败走提示行、
// 删除走确认弹窗），本组件只负责画与转交点击。
import { Checkbox, IconButton, ListRow, Row, Tag, Text, relativeTime } from "@morlay/zephyr-ui";
import { Archive, ArchiveRestore, Download, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { rowActionsStyle, rowItemStyle, rowStyle } from "./conversation-manager-page.css.ts";
import type { ConversationManagerTranslate } from "./locales.ts";
import type { ConversationRow as ConversationRowData } from "./rows-query.ts";

/** 会话行的 props。 */
export interface ConversationRowProps {
  t: ConversationManagerTranslate;
  row: ConversationRowData;
  /** 相对时间的分母（这次取数的取样时刻）。 */
  now: number;
  /** 这一行被选中。 */
  selected: boolean;
  /** 有动作在途（行上的动作按钮禁用）。 */
  busy: boolean;
  /** 选 / 取消选这一行。 */
  onToggleSelect: () => void;
  /** 归档这一行。 */
  onArchive: () => void;
  /** 取消归档这一行。 */
  onUnarchive: () => void;
  /** 导出这一行。 */
  onExport: () => void;
  /** 删除这一行（未归档时页面给理由、归档时走确认弹窗）。 */
  onRemove: () => void;
}

// 行上显示的紧凑相对时间：上游分档（`RelativeTimeUnit`），文案在本包字典。
function timeLabel(updatedAt: number, now: number, t: ConversationManagerTranslate): string {
  const { unit, n } = relativeTime(updatedAt, now);
  return t(`time.${unit}`, { n });
}

/**
 * 画一条会话行。
 * @param props - 字典、行、取样时刻、选中 / 在途与四个动作。
 * @returns 会话行元素。
 */
export function ConversationRow({
  t,
  row,
  now,
  selected,
  busy,
  onToggleSelect,
  onArchive,
  onUnarchive,
  onExport,
  onRemove,
}: ConversationRowProps): ReactNode {
  return (
    <div
      className={rowItemStyle}
      data-session-id={row.id}
      data-archived={row.archived ? "true" : "false"}
      data-subagent={row.subagent ? "true" : "false"}
    >
      <ListRow
        className={rowStyle}
        itemId={row.id}
        leading={
          <Checkbox
            hideLabel
            label={t("selectNamed", { title: row.title })}
            checked={selected}
            onChange={onToggleSelect}
          />
        }
        title={
          <Row as="span" gap={8} align="center" grow>
            <Text size="md" truncate>
              {row.title}
            </Text>
            {row.archived ? <Tag tone="neutral">{t("archived")}</Tag> : null}
            {row.subagent ? <Tag tone="quiet">{t("subagent")}</Tag> : null}
          </Row>
        }
        summary={[row.workspace, timeLabel(row.updatedAt, now, t)].join(" · ")}
        meta={
          <Row className={rowActionsStyle} gap={8} align="center" fixed>
            {row.archived ? (
              <IconButton
                label={t("unarchiveNamed", { title: row.title })}
                data-action="unarchive"
                disabled={busy}
                onClick={onUnarchive}
              >
                <ArchiveRestore size={16} strokeWidth={1.5} aria-hidden="true" />
              </IconButton>
            ) : (
              <IconButton
                label={t("archiveNamed", { title: row.title })}
                data-action="archive"
                disabled={busy}
                onClick={onArchive}
              >
                <Archive size={16} strokeWidth={1.5} aria-hidden="true" />
              </IconButton>
            )}
            <IconButton
              label={t("exportNamed", { title: row.title })}
              data-action="export"
              disabled={busy}
              onClick={onExport}
            >
              <Download size={16} strokeWidth={1.5} aria-hidden="true" />
            </IconButton>
            <IconButton
              label={t("removeNamed", { title: row.title })}
              data-action="remove"
              disabled={busy}
              aria-disabled={row.archived ? undefined : "true"}
              onClick={onRemove}
            >
              <Trash2 size={16} strokeWidth={1.5} aria-hidden="true" />
            </IconButton>
          </Row>
        }
      />
    </div>
  );
}
