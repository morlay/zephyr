# 页面布局词汇（layout vocabulary）

说「哪一块、怎么改」的三层名字：**区段**（`data-role` 锚点）+ **属性词**（改动说法）+ **TSX 骨架**（页面骨架就是组件树）。指令模板：`<区段> <属性>: <期望>`。

## 区段（从上到下）

| 区段            | data-role                                                                                                     | 是什么 · 谁给                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| 页面 / 页头     | `page` / `page-scroll` / `page-content` / `page-heading` / `page-title` / `page-description` / `page-actions` | `PageLayout` 根、滚动层、内容列；标题、说明、动作区                                        |
| 视图行          | `tabs` / `tablist` / `tab` / `tab-panel`                                                                      | 换视图的 Tabs（会话 / 统计，进地址）· `Tabs`                                               |
| 工具行 / 批量条 | `filters` / `bulk-bar`                                                                                        | 搜索 `input`、筛选 `select`、开关 `checkbox`；全选、已选计数、批量动作（有行才出现）· 页面 |
| 滚动区 / 列表组 | `list-scroll`（会话）/ `usage-scroll`（统计）/ `list-group` / `list-group-head` / `list-group-body`           | `scroll="none"` 时唯一滚动的层；分组头 + 行容器 · 页面 / `ListGroup`                       |
| 行              | `list-row` / `list-row-head` / `list-row-body` / `tag`                                                        | leading / 标题 + 摘要 / 行末 meta · `ListRow` + 页面                                       |
| 分页 / 状态     | `pagination`（`-previous` / `-link` / `-next`）/ `page-status` / `empty-state`                                | 页码、上下页；加载 / 空态 / 失败（滚动区内居中）· `Pagination` / `EmptyState`              |
| 浮层            | `toolbar` / `menu-item` / `alert-dialog` / `toast`                                                            | 浮层与反馈 · `Toolbar` / `Menu` / `Modal` / `Toast`                                        |

控件身份另有 `data-role`（`button` / `icon-button` / `input` / `select` / `checkbox` / …，见 [术语表](../GLOSSARY.md)）；动作可带 `data-action="<名>"`。

## 属性词

- 宽档 `column`（960 居中）/ `full`（撑满）；滚动归属 `content`（整页滚）/ `none`（只滚 `list-scroll`，分页贴底）。
- 密度 `sm` / `md`（控件高 28 / 32 / 36）；间距 `space.1..12` = 4..64px（页面 4/5，区内 2/3，行内 1/2）。
- 对齐：左 / 右 / 居中 / 贴底 / 撑宽；折行 `nowrap` / `wrap`；顺序说「谁在谁前 / 最右」。
- 主次 `primary`（黑底白字）/ `outline` / `ghost` / `danger`（危险）；一屏一个 primary。可见性：常驻 / hover 才显 / 收进 `Menu`（More）。

## 页面骨架（TSX）

四条固定：根是 `<PageLayout width scroll title actions>`（`actions` 里 `<Row gap={2} fixed>` 的 Button 排）；内容列是吃高度的 `<Stack gap={3} className={pageBodyStyle}>`；列内顺序 `Tabs` → `filters` → `bulk-bar` → 滚动区（`className={listScrollStyle}` 装 `ListGroup`）→ `Pagination`（贴底）；页面 `*.css.ts` 只写吃高度 / 状态居中 / 行分隔线，颜色与间距一律 `vars`。

```tsx
// 会话视图（/conversations）现状
<PageLayout data-role="page" width="full" scroll="none" title="会话管理"
  actions={<Row gap={2} fixed>                         {/* page-actions：现 4 个 outline */}
    <Button variant="outline" size="sm" data-action="import">导入会话</Button>
    <Button variant="outline" size="sm" data-action="export-filtered">导出筛选结果</Button>
    <Button variant="outline" size="sm" data-action="organize">数据整理</Button>
    <Button variant="outline" size="sm" data-action="vacuum">压缩数据库</Button></Row>}>
  <Stack gap={3} className={pageBodyStyle}>
    <Tabs className={viewTabsStyle} label="视图" value={view}
      tabs={[{ value: "sessions", label: "会话" }, { value: "usage", label: "统计" }]} />
    <Row wrap gap={3} align="center" fixed role="group" data-role="filters">
      <Row grow gap={2} align="center"><Input icon={<Search />} placeholder="搜索会话" ... /></Row>
      <Row gap={2} align="center" fixed data-filter="time"><Text size="sm" tone="tertiary">时间</Text><Select label="时间" ... /></Row>
      <Row gap={2} align="center" fixed data-filter="archived"><Text size="sm" tone="tertiary">归档状态</Text><Select label="归档状态" ... /></Row>
      <Checkbox label="显示子代理会话" checked={subagents} onChange={...} /></Row>
    <Row gap={3} align="center" justify="between" wrap fixed data-role="bulk-bar">   {/* 有行才出现 */}
      <Checkbox label="全选本页" ... />
      {selected.size > 0 && <Row gap={3} align="center" fixed><Text size="sm">已选 N 条</Text><Toolbar items={批量归档 / 批量删除 / 清空} /></Row>}</Row>
    <Stack gap={3} className={listScrollStyle} data-role="list-scroll">            {/* 唯一滚动层 */}
      {rows.length === 0 ? <div className={listStatusStyle}><EmptyState title="暂无会话。" /></div>
        : <ListGroup data-role="session-list">
            <ListRow itemId={row.id} leading={<Checkbox hideLabel label={`选择 ${row.title}`} ... />}
              title={<Row as="span" gap={2}><Text size="md" truncate>{row.title}</Text><Tag>子代理</Tag></Row>}
              summary={`${row.workspace} · ${timeLabel}`}
              meta={<Row gap={2} fixed>{/* 归档 / 导出 / 删除 三个 ghost Button */}</Row>} />
          </ListGroup>}
    </Stack>
    <Row gap={3} align="center" justify="end" fixed data-pagination="">
      <Text size="sm" tone="tertiary" tabular>第 {page} / {pageCount} 页</Text>
      <Pagination page={page} pageCount={pageCount} onChange={...} ... /></Row>
  </Stack>
</PageLayout>
```

统计视图（`/conversations/stats`）同一副身架：维度行现用 `<Tabs>`（总览 / 按模型 / 按会话）+ `<Select label="时间范围">` + 「只看子代理会话」`Checkbox`；数据区 `data-role="usage-scroll"` 里 `ListGroup`，行 `meta` 是指标格 `<Stack gap={1}><Text size="sm" tone="tertiary">标签</Text><Text size="lg" weight="medium" tabular>数值</Text></Stack>`。

### 指令 → TSX

| 你说的                           | 落到的 TSX                                                                 |
| -------------------------------- | -------------------------------------------------------------------------- |
| `page-actions` 只留主次          | 导入会话 `variant="primary"`，其余收 `<Menu label="更多">`                 |
| `filters` 标签隐藏               | 去掉可见 `<Text tone="tertiary">`，`Select` 的 `label` 留作无障碍名        |
| `bulk-bar` 并进 `filters`        | 全选 `Checkbox` 挪进 `filters` 行                                          |
| `list-row` meta 改 `icon-button` | `meta={<Row gap={1}><IconButton aria-label="归档" ... /></Row>}`           |
| `pagination` 居中                | `justify="center"`（现 `justify="end"`）                                   |
| 统计维度行换 `SegmentedControl`  | 维度行 `<Tabs>` 换成 `<SegmentedControl label="用量维度" options={...} />` |

组件词（TSX 能用的）：`PageLayout` · `Stack` / `Row` / `Text` · `Tabs` / `SegmentedControl` · `Input` / `Select` / `Checkbox` / `Switch` · `Button` / `IconButton` / `Menu` · `ListGroup` / `ListRow` / `Tag` · `Pagination` · `EmptyState` / `Spinner` / `Feedback` / `Toast` · `AlertDialog` / `Modal`（以 barrel 导出为准）。

验证：按 `data-role` 取 `getBoundingClientRect()` 与截图（agent-browser）看位置 / 高度 / 溢出 / 跳动；验收时同一套词说回。
