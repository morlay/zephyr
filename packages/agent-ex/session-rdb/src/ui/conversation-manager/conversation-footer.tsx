// 分页行：第 N / M 页的读数 + `Pagination`（上一页 / 页码 / 下一页）。
//
// 它固定在列表下面（`ListContainer` 的 `footer` 那一层），不随列表滚；有行时才画。
import { Pagination, Row, Text } from "@morlay/zephyr-ui";
import type { ReactNode } from "react";
import type { ConversationManagerTranslate } from "./locales.ts";

/** 分页行的 props。 */
export interface ConversationFooterProps {
  t: ConversationManagerTranslate;
  /** 当前页（夹在 `1..pageCount` 里）。 */
  page: number;
  pageCount: number;
  /** 换页。 */
  onPage: (page: number) => void;
}

/**
 * 画分页行。
 * @param props - 字典、当前页与总页数、换页回调。
 * @returns 分页行元素。
 */
export function ConversationFooter({
  t,
  page,
  pageCount,
  onPage,
}: ConversationFooterProps): ReactNode {
  return (
    <Row
      gap={12}
      align="center"
      justify="end"
      fixed
      data-pagination=""
      data-page-current={page}
      data-page-total={pageCount}
    >
      <Text size="sm" tone="tertiary" tabular>
        {t("page.label", { page, total: pageCount })}
      </Text>
      <Pagination
        page={page}
        pageCount={pageCount}
        onChange={onPage}
        label={t("page.nav")}
        previousLabel={t("page.previous")}
        nextLabel={t("page.next")}
      />
    </Row>
  );
}
