// 选择那一行（`ListHeader` 的一行，对齐 GitHub 的选中态）：
// - `ConversationBulkSelect`（左格）：全选复选框（**只露方框**，文案进视觉隐藏）+「已选 N 条」；
// - `ConversationBulkBar`（左格、紧跟计数）：批量动作**左对齐**——「归档」（Archive 图标）、「批量删除」（Trash 图标）
//   是带图标的 outline 按钮，末尾一个方形 `IconButton`（x）清空选择；**有选择才画**。
//
// 选中之后筛选器让位给批量动作（`ConversationHeader` 里换），清空选择/收选择后筛选器回来——同一行、同一位置。
import { Button, IconButton, Row, SelectCheckbox, Text } from "@morlay/zephyr-ui";
import { Archive, Trash2, X } from "lucide-react";
import type { ReactNode } from "react";
import type { ConversationManagerTranslate } from "./locales.ts";

/** 批量选择：选择那一行的两半共用的一份（选中集、全选态与三个批量动作）。 */
export interface ConversationSelection {
  /** 选中的 id 集（当前页里有效的那些）。 */
  readonly ids: ReadonlySet<string>;
  /** 已选条数。 */
  readonly count: number;
  /** 本页全选。 */
  readonly allSelected: boolean;
  /** 部分选中（全选按钮落 indeterminate）。 */
  readonly someSelected: boolean;
  /** 选 / 取消选一行。 */
  readonly toggle: (id: string) => void;
  /** 全选 / 取消全选本页。 */
  readonly toggleAll: () => void;
  /** 批量归档（页面走确认弹窗）。 */
  readonly onArchive: () => void;
  /** 批量删除（页面走确认弹窗）。 */
  readonly onRemove: () => void;
  /** 清空选择。 */
  readonly onClear: () => void;
}

/** 选择行左格（计数那一格）的 props。 */
export interface ConversationBulkSelectProps {
  t: ConversationManagerTranslate;
  selection: ConversationSelection;
}

/**
 * 画选择行的计数那一格：全选方框（`hideLabel`，文案是无障碍名）+ 已选计数（没选时不画文字）。
 * @param props - 字典与选择。
 * @returns 这一格里的两件（由 `ListHeader` 的 `select` 槽装着，同一个 flex 行）。
 */
export function ConversationBulkSelect({ t, selection }: ConversationBulkSelectProps): ReactNode {
  return (
    <>
      <SelectCheckbox
        hideLabel
        label={t("selectAll")}
        checked={selection.allSelected}
        indeterminate={selection.someSelected && !selection.allSelected}
        onChange={selection.toggleAll}
      />
      {selection.count === 0 ? null : (
        <Text size="sm" weight="medium">
          {t("bulk.selected", { count: selection.count })}
        </Text>
      )}
    </>
  );
}

/** 批量动作的 props。 */
export interface ConversationBulkBarProps {
  t: ConversationManagerTranslate;
  /** 有动作在途（批量动作按钮按它禁用）。 */
  busy: boolean;
  selection: ConversationSelection;
}

/**
 * 画批量动作（左对齐、紧跟已选计数）：归档、批量删除与清空选择；没有选择时返回 `null`（整条不画）。
 * @param props - 字典、在途标记与选择。
 * @returns 批量动作那一组（`data-role="bulk-bar"`）；没有选择时 `null`。
 */
export function ConversationBulkBar({ t, busy, selection }: ConversationBulkBarProps): ReactNode {
  if (selection.count === 0) return null;
  return (
    <Row gap={8} align="center" wrap fixed data-role="bulk-bar" data-bulk="active">
      <Button
        variant="outline"
        size="sm"
        data-action="bulk-archive"
        disabled={busy}
        aria-label={t("bulk.archiveNamed", { count: selection.count })}
        onClick={selection.onArchive}
        icon={<Archive size={14} strokeWidth={1.5} aria-hidden="true" />}
      >
        {t("bulk.archive")}
      </Button>
      <Button
        variant="outline"
        size="sm"
        data-action="bulk-remove"
        disabled={busy}
        aria-label={t("bulk.removeNamed", { count: selection.count })}
        onClick={selection.onRemove}
        icon={<Trash2 size={14} strokeWidth={1.5} aria-hidden="true" />}
      >
        {t("bulk.remove")}
      </Button>
      <IconButton label={t("bulk.clear")} data-action="bulk-clear" onClick={selection.onClear}>
        <X size={16} strokeWidth={1.5} aria-hidden="true" />
      </IconButton>
    </Row>
  );
}
