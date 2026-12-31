// 会话视图顶部的搜索条（卡片外）：`SearchBar` 里「生效筛选的标签（`FilteredTags`）+ 搜索输入（`Input bare`）+ 清空按钮」。
//
// 标签只画「不是默认值」的筛选：时间（近 7 天 / 近 30 天）、归档状态（仅已归档 / 未归档）、显示子代理会话；
// 点标签上的 x 就把那一项重置回默认（走 `useRowsQuery` 的 setter）。全默认时 `FilteredTags` 整组不画。
// 搜索输入的下推与防抖归 `useRowsQuery`（`query` 就是它），这里只画与转交点击。
// 框的外壳是 `SearchBar` 的（与 `Input` 的外壳同一档），所以输入走 `bare` 档——不「框里套框」。
import {
  FilteredTags,
  IconButton,
  Input,
  SearchBar,
  type FilteredTagItem,
} from "@morlay/zephyr-ui";
import { Search, X } from "lucide-react";
import type { ReactNode } from "react";
import type { ConversationManagerTranslate } from "./locales.ts";
import type {
  ConversationArchivedFilter,
  ConversationTimeFilter,
  RowsQuery,
} from "./rows-query.ts";

/** 会话搜索条的 props。 */
export interface ConversationSearchBarProps {
  t: ConversationManagerTranslate;
  /** 取数与筛选状态（搜索输入、标签与重置都读它）。 */
  query: RowsQuery;
}

// 非默认的时间筛选 → 标签文案的键。
function timeTagKey(
  filter: Exclude<ConversationTimeFilter, "all">,
): "filter.time.7d" | "filter.time.30d" {
  return filter === "7d" ? "filter.time.7d" : "filter.time.30d";
}

// 非默认的归档筛选 → 标签文案的键。
function archivedTagKey(
  filter: Exclude<ConversationArchivedFilter, "all">,
): "filter.archived.only" | "filter.archived.unarchived" {
  return filter === "only" ? "filter.archived.only" : "filter.archived.unarchived";
}

/**
 * 画会话搜索条：生效筛选的标签 + 搜索框 + 清空按钮。
 * @param props - 字典与取数 / 筛选状态。
 * @returns 搜索条元素。
 */
export function ConversationSearchBar({ t, query }: ConversationSearchBarProps): ReactNode {
  const tags: FilteredTagItem[] = [];
  if (query.timeFilter !== "all") {
    const label = t(timeTagKey(query.timeFilter));
    tags.push({
      key: "time",
      label,
      removeLabel: t("filter.removeTag", { label }),
      onRemove: () => {
        query.setTimeFilter("all");
      },
    });
  }
  if (query.archivedFilter !== "all") {
    const label = t(archivedTagKey(query.archivedFilter));
    tags.push({
      key: "archived",
      label,
      removeLabel: t("filter.removeTag", { label }),
      onRemove: () => {
        query.setArchivedFilter("all");
      },
    });
  }
  if (query.showSubagents) {
    const label = t("showSubagents");
    tags.push({
      key: "subagents",
      label,
      removeLabel: t("filter.removeTag", { label }),
      onRemove: query.toggleSubagents,
    });
  }
  return (
    <SearchBar tags={<FilteredTags items={tags} />}>
      <Input
        bare
        data-filter="search"
        type="search"
        icon={<Search size={16} strokeWidth={1.5} aria-hidden="true" />}
        value={query.query}
        placeholder={t("search")}
        aria-label={t("search")}
        onChange={(event) => {
          query.setQuery(event.currentTarget.value);
        }}
      />
      {query.query === "" ? null : (
        <IconButton label={t("clearSearch")} onClick={query.clearQuery}>
          <X size={16} strokeWidth={1.5} aria-hidden="true" />
        </IconButton>
      )}
    </SearchBar>
  );
}
