// 会话列表容器：列表页骨架（`ListContainer`）装三层——
//   header = 待迁移 banner + 列表头（`ListHeader`：全选 / 过滤 / 批量条）+ 反馈（`ConversationHeader`）
//   children = 卡片内容区（`ListContent` 装 `ConversationList`）
//   status = 空态 / 空搜索（`EmptyState`；有行时画 `ListContent` 里的列表）
//   footer = 分页行（`ConversationFooter`；没有行时不画）
//
// 页面正文里只有这里的滚动区是滚动的（`PageLayout` 的 `scroll="none"` 把滚动交给这一层）：
// 顶区与底区都不随列表走。
import { Button, EmptyState, ListContainer, ListContent } from "@morlay/zephyr-ui";
import type { ReactNode } from "react";
import type { ActionFeedback } from "../shared/action-feedback.ts";
import type { ConversationSelection } from "./conversation-bulk-bar.tsx";
import { ConversationFooter } from "./conversation-footer.tsx";
import { ConversationHeader } from "./conversation-header.tsx";
import { ConversationList } from "./conversation-list.tsx";
import type { ConversationImportStage } from "./conversation-manager.controller.ts";
import type { ConversationManagerTranslate } from "./locales.ts";
import type { OpsActions } from "./ops-actions.ts";
import type { ConversationRow as ConversationRowData, RowsQuery } from "./rows-query.ts";

/** 会话列表容器的 props。 */
export interface ConversationListContainerProps {
  t: ConversationManagerTranslate;
  /** 取数与筛选状态（行、页码、反馈与播报都从它来）。 */
  query: RowsQuery;
  /** 动作反馈（失败提示、在途标记、批量条禁用）。 */
  feedback: ActionFeedback;
  /** 运维入口判据（banner）。 */
  banner: OpsActions["banner"];
  organizing: boolean;
  /** 点「去整理」（页面走确认弹窗）。 */
  onOrganize: () => void;
  /** 导入阶段（null = 没有在途导入）。 */
  importStage: ConversationImportStage | null;
  /** 选择与批量动作（批量条与行首选择框共用）。 */
  selection: ConversationSelection;
  /** 有动作在途（行上的动作按钮按它禁用）。 */
  busy: boolean;
  /** 相对时间的分母（这次取数的取样时刻）。 */
  now: number;
  /** 行上的动作（页面实现：失败走提示行、成功重拉并移焦点）。 */
  onArchive: (row: ConversationRowData) => void;
  onUnarchive: (row: ConversationRowData) => void;
  onExport: (row: ConversationRowData) => void;
  /** 删除一行（未归档时页面给理由、归档时走确认弹窗）。 */
  onRemove: (row: ConversationRowData) => void;
  /** 空态里的导入入口（打开文件选择）。 */
  onPickFile: () => void;
}

/**
 * 画会话列表容器：顶区、滚动区（状态态或列表）与分页。
 * @param props - 字典、取数 / 反馈 / 运维 / 选择与各类回调。
 * @returns 列表容器元素。
 */
export function ConversationListContainer({
  t,
  query,
  feedback,
  banner,
  organizing,
  onOrganize,
  importStage,
  selection,
  busy,
  now,
  onArchive,
  onUnarchive,
  onExport,
  onRemove,
  onPickFile,
}: ConversationListContainerProps): ReactNode {
  const rows = query.rows;
  // 空态：一份会话都没有时给导入入口（空态不能吞掉自救动作）；搜索无结果时只说这一句。
  const status =
    rows.length === 0 ? (
      <div data-status={query.settledQuery === "" ? "empty" : "empty-search"}>
        <EmptyState
          title={query.settledQuery === "" ? t("empty") : t("emptySearch")}
          {...(query.settledQuery === ""
            ? {
                action: (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={importStage !== null}
                    onClick={onPickFile}
                  >
                    {t("import")}
                  </Button>
                ),
              }
            : {})}
        />
      </div>
    ) : undefined;
  return (
    <ListContainer
      data-list=""
      data-search-stage={query.searchStage}
      aria-busy={query.loading ? "true" : undefined}
      header={
        <ConversationHeader
          t={t}
          query={query}
          feedback={feedback}
          banner={banner}
          organizing={organizing}
          onOrganize={onOrganize}
          importStage={importStage}
          selection={selection}
        />
      }
      status={status}
      footer={
        rows.length === 0 ? undefined : (
          <ConversationFooter
            t={t}
            page={query.currentPage}
            pageCount={query.pageCount}
            onPage={query.goToPage}
          />
        )
      }
    >
      <ListContent>
        <ConversationList
          t={t}
          rows={rows}
          now={now}
          busy={busy}
          selection={selection}
          onArchive={onArchive}
          onUnarchive={onUnarchive}
          onExport={onExport}
          onRemove={onRemove}
        />
      </ListContent>
    </ListContainer>
  );
}
