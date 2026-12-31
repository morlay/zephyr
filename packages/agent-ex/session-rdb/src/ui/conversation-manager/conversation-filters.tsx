// 过滤行（`ListHeader` 的 `filters` 槽）：时间下拉 + 归档状态下拉 + 「显示子代理会话」勾选框。
//
// 行本身用通用件 `Filters`（`role="group"` + 无障碍名 + `data-role="filters"`，换行 / 对齐 / 间距在它那儿）；
// 搜索框搬去了卡片外的 `ConversationSearchBar`。四个值的下推与防抖都归 `useRowsQuery`（`query` 就是它）。
import { Checkbox, Filters, Row, Select, Text, type SelectOption } from "@morlay/zephyr-ui";
import type { ReactNode } from "react";
import type { ConversationManagerTranslate } from "./locales.ts";
import type {
  ConversationArchivedFilter,
  ConversationTimeFilter,
  RowsQuery,
} from "./rows-query.ts";

/** 过滤行的 props。 */
export interface ConversationFiltersProps {
  t: ConversationManagerTranslate;
  /** 取数与筛选状态（`useRowsQuery` 的返回）：值、下推与防抖都在它身上。 */
  query: RowsQuery;
}

// 时间下拉的选项（缺省「全部时间」在最前）。
function timeOptions(t: ConversationManagerTranslate): SelectOption[] {
  return [
    { value: "all", label: t("filter.time.all") },
    { value: "7d", label: t("filter.time.7d") },
    { value: "30d", label: t("filter.time.30d") },
  ];
}

// 归档状态下拉的选项。
function archivedOptions(t: ConversationManagerTranslate): SelectOption[] {
  return [
    { value: "all", label: t("filter.archived.all") },
    { value: "only", label: t("filter.archived.only") },
    { value: "unarchived", label: t("filter.archived.unarchived") },
  ];
}

// 下拉回来的值是不是一个已知的时间筛选（`Select` 给 `string | null`）。
function isTimeFilter(value: string | null): value is ConversationTimeFilter {
  return value === "all" || value === "7d" || value === "30d";
}

// 下拉回来的值是不是一个已知的归档筛选。
function isArchivedFilter(value: string | null): value is ConversationArchivedFilter {
  return value === "all" || value === "only" || value === "unarchived";
}

/**
 * 画过滤行：时间 + 归档状态 + 显示子代理。
 * @param props - 字典与取数状态。
 * @returns 过滤行元素（`Filters` 的组）。
 */
export function ConversationFilters({ t, query }: ConversationFiltersProps): ReactNode {
  return (
    <Filters label={t("filter.label")}>
      <Row gap={8} align="center" fixed data-filter="time">
        <Text size="sm" tone="tertiary">
          {t("filter.time")}
        </Text>
        <Select
          label={t("filter.time")}
          value={query.timeFilter}
          options={timeOptions(t)}
          onChange={(next) => {
            if (isTimeFilter(next) && next !== query.timeFilter) query.setTimeFilter(next);
          }}
        />
      </Row>
      <Row gap={8} align="center" fixed data-filter="archived">
        <Text size="sm" tone="tertiary">
          {t("filter.archived")}
        </Text>
        <Select
          label={t("filter.archived")}
          value={query.archivedFilter}
          options={archivedOptions(t)}
          onChange={(next) => {
            if (isArchivedFilter(next) && next !== query.archivedFilter) {
              query.setArchivedFilter(next);
            }
          }}
        />
      </Row>
      <Row gap={8} align="center" fixed data-filter="subagents">
        <Checkbox
          label={t("showSubagents")}
          checked={query.showSubagents}
          onChange={query.toggleSubagents}
        />
      </Row>
    </Filters>
  );
}
