// 场景二：列表工作台——Tabs / Toolbar / ListGroup / ListRow / Tag / Pagination
// 搭成的一页「会话收件箱」：切筛选、工具条动作、可展开的行、分页。
import { useState, type ReactNode } from "react";
import {
  ListGroup,
  ListRow,
  Pagination,
  Row,
  Stack,
  Tabs,
  TabsPanel,
  Tag,
  Text,
  Toolbar,
  type TabsOption,
  type ToolbarItem,
} from "@morlay/zephyr-ui";

import { blockStyle } from "../gallery.css.ts";

type InboxTab = "all" | "unread" | "archived";

const INBOX_TABS: readonly TabsOption<InboxTab>[] = [
  { value: "all", label: "全部" },
  { value: "unread", label: "未读" },
  { value: "archived", label: "归档" },
];

const TOOLBAR_ITEMS: readonly ToolbarItem[] = [
  { kind: "button", value: "star", label: "标星" },
  { kind: "button", value: "mute", label: "静音" },
  { kind: "separator", value: "sep-1" },
  { kind: "button", value: "archive", label: "归档" },
  { kind: "button", value: "delete", label: "删除（禁用）", disabled: true },
];

interface InboxRow {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly meta: string;
  readonly unread: boolean;
  readonly archived: boolean;
  readonly body: string;
}

const INBOX_ROWS: readonly InboxRow[] = [
  {
    id: "review",
    title: "设计评审：组件补全",
    summary: "来自 设计组",
    meta: "2 分钟前",
    unread: true,
    archived: false,
    body: "展开的行正文：三处视觉差异都在这一版对齐。",
  },
  {
    id: "theme",
    title: "主题 token 升版",
    summary: "来自 框架组",
    meta: "昨天",
    unread: true,
    archived: false,
    body: "展开的行正文：深色档的 12 条 token 改了默认值。",
  },
  {
    id: "release",
    title: "0.4.0 发布说明",
    summary: "来自 发布组",
    meta: "上周",
    unread: false,
    archived: false,
    body: "展开的行正文：发布线只发四个包。",
  },
  {
    id: "legacy",
    title: "旧版会话页下线",
    summary: "来自 会话组",
    meta: "上个月",
    unread: false,
    archived: true,
    body: "展开的行正文：旧路径不再兜底。",
  },
];

/**
 * 一条筛选下该显示哪些行。
 * @param rows - 全部行。
 * @param tab - 当前筛选。
 * @returns 过滤后的行。
 */
function rowsOf(rows: readonly InboxRow[], tab: InboxTab): readonly InboxRow[] {
  if (tab === "unread") return rows.filter((row) => row.unread && !row.archived);
  if (tab === "archived") return rows.filter((row) => row.archived);
  return rows.filter((row) => !row.archived);
}

/**
 * 列表工作台场景。
 * @returns 一块收件箱卡片（筛选、工具条、行、分页）。
 */

/** 场景元数据：首页按 `order` 排序，`components` 是它引到的组件（首页据此画组件入口）。 */
export const meta = {
  order: 20,
  title: "列表工作台",
  description:
    "Tabs 定筛选，Toolbar 摆批量动作，ListGroup / ListRow 出可展开的行，Pagination 翻页，Tag 标注读数。",
  components: ["Tabs", "Toolbar", "ListGroup", "ListRow", "Pagination", "Tag"],
} as const;

export function Scene(): ReactNode {
  const [tab, setTab] = useState<InboxTab>("all");
  const [action, setAction] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const rows = rowsOf(INBOX_ROWS, tab);
  return (
    <Stack gap={12} boxed pad="card" data-role="gallery-scene-inbox">
      <Tabs label="收件箱筛选" value={tab} tabs={INBOX_TABS} onChange={setTab}>
        {INBOX_TABS.map((option) => (
          <TabsPanel key={option.value} value={option.value}>
            <Text size="sm" tone="secondary">
              {`${rowsOf(INBOX_ROWS, option.value).length} 条会话`}
            </Text>
          </TabsPanel>
        ))}
      </Tabs>
      <Row gap={12} align="center" wrap>
        <Toolbar label="批量动作" items={TOOLBAR_ITEMS} onAction={setAction} />
        <span data-role="gallery-echo">{action === "" ? "未按" : `按了 ${action}`}</span>
        <Tag tone="info">{`第 ${page} 页`}</Tag>
      </Row>
      <ListGroup title="会话" meta={`${rows.length} 条`} className={blockStyle}>
        {rows.map((row) => (
          <ListRow
            key={row.id}
            itemId={row.id}
            title={row.title}
            summary={row.summary}
            meta={row.meta}
            unread={row.unread}
            selected={expandedId === row.id}
            expandable
            expanded={expandedId === row.id}
            onToggle={() => {
              setExpandedId(expandedId === row.id ? null : row.id);
            }}
          >
            <Text size="sm" tone="secondary">
              {row.body}
            </Text>
          </ListRow>
        ))}
      </ListGroup>
      <Pagination
        page={page}
        pageCount={5}
        label="会话分页"
        previousLabel="上一页"
        nextLabel="下一页"
        onChange={setPage}
      />
    </Stack>
  );
}
