# 页面布局词汇（layout vocabulary）

布局分三层：**页面语义组件**（说什么东西）→ **通用骨架组件**（zephyr-ui）→ **控件与样式细节**（收在组件内部）。沟通说前两层；细节不进指令。

## 1. 通用骨架（zephyr-ui，`@morlay/zephyr-ui`）

```tsx
PageLayout = Column(                             // 页面壳；width: column|full、scroll: content|none
  PageLayoutHeader?,                             // 页头 Column，底边一条 0.5px 线
  PageLayoutContent,                             // 内容列：description + children
)
PageLayoutHeader = Column(
  Row(Title?, Actions?),                         // 这一行是窗口拖动区
  Subtitle?,                                     // 视图 tabs / 页内导航（页头内，线下即内容）
)
ListContainer = Column(                          // 列表面板：整体一张卡片（描边 + 圆角 + base 底）
  Header?,                                       // 卡片头（浅灰底 + 底线）：ListHeader / 提示 / 反馈
  Status? | ListContent,                         // 唯一滚动层：状态居中，或列表内容
  Footer?,                                       // 卡片底（顶线）：分页
)
SearchBar(tags: FilteredTags, Input(bare), actions?)   // 卡片外：生效筛选标签 + 搜索输入（框画在 SearchBar 上）
ListHeader(select: SelectCheckbox, leading?, filters: Filters, actions?)   // 卡片头一行（高 32，两态互换）
ListContent(children)                            // 卡片内列表内容（行紧贴）
```

锚点（`data-role`）：`page` / `page-heading` / `page-title` / `page-actions` / `page-subtitle` / `page-content`；`search-bar`（`search-box` / `search-actions`）/ `filtered-tags`（`filtered-tag` / `filtered-tag-remove`）；`list-container` / `list-header`（浅灰区）/ `list-header-row`（`list-header-leading` / `list-header-select` / `list-header-trailing` / `list-header-body`）/ `list-scroll` / `list-status` / `list-content` / `list-footer`；`select-checkbox` / `filters` / `bulk-bar`；`segmented-control` / `tabs` / `list-group` / `list-row`（`-head` / `-body`）/ `tag` / `pagination` / `empty-state` / `toast`。布局原语 `Stack`（= 列 / `Column`）/ `Row` / `Text` 的 `gap` / `align` / `justify` / `wrap` 是内部细节。

## 2. 页面语义组件（会话管理页为例）

| 语义     | 名字                        | 是什么                                                                                                                                                      |
| -------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 页       | `ConversationPage`          | `PageLayout`：`subtitle` + `actions` + 正文                                                                                                                 |
| 页头动作 | `ConversationActions`       | 导入会话 / 导出筛选结果 / 运维动作                                                                                                                          |
| 视图行   | `ConversationNavTabs`       | 会话 / 统计（进地址，放页头 `subtitle`）                                                                                                                    |
| 搜索条   | `ConversationSearchBar`     | `SearchBar`：`FilteredTags`（非默认筛选，点 x 重置）+ `Input bare` + 清空                                                                                   |
| 列表卡片 | `ConversationListContainer` | `ListContainer`：`ConversationHeader` + `ConversationList` + `ConversationFooter`                                                                           |
| 卡片头   | `ConversationHeader`        | banner + `ListHeader`（`select` = 全选 + 已选计数；`filters` = `ConversationFilters`；选中态 `leading` = `ConversationBulkBar` 批量动作，筛选器让位）+ 反馈 |
| 列表内容 | `ConversationList`          | `ListContent` 里的 `ListGroup`，行 `ConversationRow`                                                                                                        |
| 行       | `ConversationRow`           | `Checkbox` + 标题与标签 + 摘要 + 行末三个方形 `IconButton`（hover 才显）                                                                                    |
| 分页     | `ConversationFooter`        | 第 N/M 页 + `Pagination`                                                                                                                                    |
| 统计     | `UsageView`                 | 同卡片：`ListHeader(leading=SegmentedControl(维度), filters=Filters(范围 + 只看子代理))` + `ListContent`                                                    |

## 3. TSX 表达

```tsx
<PageLayout title="会话管理" width="full" scroll="none"
  subtitle={<ConversationNavTabs view={view} onView={selectView} />}
  actions={<ConversationActions … />}>
  {view === "usage" ? <UsageView … /> : (
    <>
      <ConversationSearchBar query={rowsQuery} t={t} />     {/* 卡片外 */}
      <ConversationListContainer … />                        {/* 卡片 */}
    </>
  )}
</PageLayout>

// 卡片 = 骨架 + 语义件（细节在各件内部）
<ListContainer header={<ConversationHeader … />} status={emptyOrLoading}
  footer={<ConversationFooter … />}>
  <ConversationList rows={rows} />
</ListContainer>
```

## 4. 档位词（要更细才说）

- 主次：`primary`（黑底白字，一屏一个）/ `outline` / `ghost` / `danger`；可见性：常驻 / hover 才显 / 收 More；密度 `sm` / `md`；间距：紧凑 8 / 常规 12 / 页面 16–20；对齐：左 / 右 / 居中 / 贴底。

## 5. 指令怎么说

- 「`ConversationActions` 只留主次：导入会话 primary，其余收 More」
- 「`ConversationFilters` 标签隐藏，只留两个 Select + 子代理 Checkbox」
- 「`ConversationRow` 行末常驻（不是 hover 才显）」
- 「`ConversationFooter` 分页居中」
- 「`ListHeader` 选中态：批量动作贴右（与 GitHub 一致）」
- 「`UsageView` 的 `Filters` 挪到维度旁」

## 6. 验证

按 `data-role` 取 `getBoundingClientRect()` 与截图（agent-browser）看位置 / 高度 / 溢出 / 跳动；验收时同一套词说回。
