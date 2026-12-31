// 列表卡片顶区（`ListContainer` 的浅灰 `header` 槽）：待迁移 banner + 列表头（`ListHeader`：左全选、右过滤行，
// 第二行是批量条）+ 三条反馈 + 播报。
//
// 三条反馈分别是：导入在途（阶段）、动作失败（结果）、刷新失败（旧行仍在、可重试）——它们都属于「工具行这一层」
// 的消息，不随列表滚走。播报（`data-announce="rows"`）是给读屏的隐藏行。
import { Button, ListHeader, Row, Text, VisuallyHidden } from "@morlay/zephyr-ui";
import type { ReactNode } from "react";
import type { ActionFeedback } from "../shared/action-feedback.ts";
import { Feedback } from "../shared/feedback.tsx";
import {
  ConversationBulkBar,
  ConversationBulkSelect,
  type ConversationSelection,
} from "./conversation-bulk-bar.tsx";
import { ConversationFilters } from "./conversation-filters.tsx";
import { bannerStyle } from "./conversation-manager-page.css.ts";
import type { ConversationImportStage } from "./conversation-manager.controller.ts";
import type { ConversationManagerTranslate } from "./locales.ts";
import type { OpsActions } from "./ops-actions.ts";
import type { RowsQuery } from "./rows-query.ts";

/** 顶区的 props。 */
export interface ConversationHeaderProps {
  t: ConversationManagerTranslate;
  /** 取数与筛选状态（过滤行、刷新失败、全选与「有没有行」都从它来）。 */
  query: RowsQuery;
  /** 动作反馈（失败提示与在途标记）。 */
  feedback: ActionFeedback;
  /** 运维入口判据：有待迁移 / 未建索引的会话时出 banner。 */
  banner: OpsActions["banner"];
  /** 数据整理在途（banner 的直达动作按它禁用）。 */
  organizing: boolean;
  /** 点「去整理」（页面走确认弹窗）。 */
  onOrganize: () => void;
  /** 导入阶段（null = 没有在途导入）。 */
  importStage: ConversationImportStage | null;
  /** 选择与批量动作（全选与批量条）。 */
  selection: ConversationSelection;
}

/**
 * 画列表卡片顶区：banner、列表头（全选 / 过滤 / 批量条）、反馈与播报。
 * @param props - 字典、取数 / 动作反馈、运维判据、在途与选择。
 * @returns 顶区内容（由 `ListContainer` 的 `header` 那一层装着）。
 */
export function ConversationHeader({
  t,
  query,
  feedback,
  banner,
  organizing,
  onOrganize,
  importStage,
  selection,
}: ConversationHeaderProps): ReactNode {
  // 选中之后那一行换成批量动作（筛选器让位）：两态同一行、同一位置，行高固定 32（`ListHeader` 的行），
  // 切换时不跳。
  const hasSelection = selection.count > 0;
  return (
    <>
      {banner.visible ? (
        // 只说「有历史会话还没建索引」这一件事，并给一条直达动作（不解释后续）。
        <Row gap={12} align="center" className={bannerStyle} data-role="migration-banner">
          <Text size="sm">{t("banner.unmigrated", { sessions: banner.sessions })}</Text>
          <Button
            variant="outline"
            size="sm"
            data-action="banner-organize"
            disabled={organizing || feedback.busy}
            onClick={onOrganize}
          >
            {t("banner.goOrganize")}
          </Button>
        </Row>
      ) : null}
      <ListHeader
        select={
          // 全选要有行才有意义（空库时那一格不画）；「已选 N 条」紧跟在全选后面（同一格）。
          query.rows.length === 0 ? undefined : (
            <ConversationBulkSelect t={t} selection={selection} />
          )
        }
        // 选中之后：计数后面紧跟批量动作（左对齐，与 GitHub 的选中态同一形态），筛选器让位；
        // 没选中：右组是筛选器。两态同一行、行高固定 32，切换不跳。
        leading={
          hasSelection ? (
            <ConversationBulkBar t={t} busy={feedback.busy} selection={selection} />
          ) : undefined
        }
        filters={hasSelection ? undefined : <ConversationFilters t={t} query={query} />}
      />
      {importStage === null ? null : (
        <Feedback
          tone="notice"
          source="import"
          busy
          text={t(importStage === "reading" ? "import.reading" : "import.committing")}
        />
      )}
      {feedback.failure === null ? null : (
        <Feedback tone="failure" source="result" text={feedback.failure} />
      )}
      {query.failure === null ? null : (
        <Feedback
          tone="failure"
          source="reload"
          text={query.failure}
          retry={{
            label: t("retry"),
            onRetry: () => {
              void query.reload();
            },
          }}
        />
      )}
      <VisuallyHidden>
        <span role="status" data-announce="rows">
          {query.announcement ?? ""}
        </span>
      </VisuallyHidden>
    </>
  );
}
