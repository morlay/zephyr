// 分页：上一页 / 页码 / 省略号 / 下一页，当前页之外的页码可点。
// 页码范围（`paginationRange`）、点一项与键盘走位后的焦点归还、`aria-current="page"` 与
// `aria-disabled` 都由 `@ui-sdk/react/pagination` 绑定；`page` 由调用方持有。
// 视觉自写（上游 `ui-primitives` 没有同名件）：页码与步进按钮照本包 `IconButton.css.ts` 的 28×28
// 方按钮（radius-sm、hover 底），当前页给主色（黑 / 白）底 + 主色上的前景（与上游 `Button.module.css` 的 primary 档同值），
// 省略号用三级字色。

import type { ReactNode } from "react";
import {
  Pagination as UiPagination,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationList,
  PaginationNext,
  PaginationPrevious,
  paginationRange,
} from "@ui-sdk/react/pagination";
import { classes } from "../classes.ts";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { paginationRecipe } from "./Pagination.css.ts";

export interface PaginationProps {
  /** 当前页（从 1 起）；控件完全受控。 */
  page: number;
  /** 总页数（至少 1）。 */
  pageCount: number;
  /** 请求的下一页。 */
  onChange: (next: number) => void;
  /** 这一组页码的无障碍名（本地化，由渲染点给）。 */
  label: string;
  /** 上一页按钮的无障碍名（本地化，由渲染点给）。 */
  previousLabel: string;
  /** 下一页按钮的无障碍名（本地化，由渲染点给）。 */
  nextLabel: string;
  /** 当前页两侧各显示几页；缺省 1。 */
  siblings?: number | undefined;
  /** 两端各固定显示几页；缺省 1。 */
  boundaries?: number | undefined;
  /** 是否整体禁用（每一项都不可点，但仍在 DOM 上）。 */
  disabled?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一组分页。
 * @param props - 当前页、总页数、回调与无障碍名。
 * @returns 分页导航（上一页 + 页码 / 省略号 + 下一页）。
 */
export function Pagination({
  page,
  pageCount,
  onChange,
  label,
  previousLabel,
  nextLabel,
  siblings,
  boundaries,
  disabled = false,
  className,
}: PaginationProps): ReactNode {
  const range = paginationRange({
    page,
    pageCount,
    ...(siblings === undefined ? {} : { siblings }),
    ...(boundaries === undefined ? {} : { boundaries }),
  });
  return (
    <UiPagination
      page={page}
      pageCount={pageCount}
      onPageChange={(next) => {
        onChange(next);
      }}
      disabled={disabled}
      aria-label={label}
      data-role="pagination"
      className={classes(paginationRecipe().root, className)}
    >
      <PaginationList className={classes(paginationRecipe().list)}>
        <PaginationItem className={classes(paginationRecipe().item)}>
          <PaginationPrevious
            aria-label={previousLabel}
            data-role="pagination-previous"
            className={(state) => classes(paginationRecipe(state).previous)}
          >
            <ChevronLeft size={14} strokeWidth={1.5} aria-hidden="true" />
          </PaginationPrevious>
        </PaginationItem>
        {range.map((entry) =>
          typeof entry === "number" ? (
            <PaginationItem key={entry} className={classes(paginationRecipe().item)}>
              <PaginationLink
                page={entry}
                data-role="pagination-link"
                data-page={entry}
                className={(state) => classes(paginationRecipe(state).link)}
              >
                {entry}
              </PaginationLink>
            </PaginationItem>
          ) : (
            <PaginationItem key={entry} className={classes(paginationRecipe().item)}>
              <PaginationEllipsis className={classes(paginationRecipe().ellipsis)} />
            </PaginationItem>
          ),
        )}
        <PaginationItem className={classes(paginationRecipe().item)}>
          <PaginationNext
            aria-label={nextLabel}
            data-role="pagination-next"
            className={(state) => classes(paginationRecipe(state).next)}
          >
            <ChevronRight size={14} strokeWidth={1.5} aria-hidden="true" />
          </PaginationNext>
        </PaginationItem>
      </PaginationList>
    </UiPagination>
  );
}
