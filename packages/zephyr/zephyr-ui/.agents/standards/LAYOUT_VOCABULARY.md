# 页面布局词汇（layout vocabulary）

用一套稳定名字说「哪一块、怎么改」：**区段**（`data-role` 是 DOM 锚点，可定位、可截图、可 eval 量矩形）+ **属性词**（改动说法）。
指令模板：`<区段> <属性>: <期望>`。例：「`page-actions` 只留主次两个；`filters` 标签 inline、gap space.2」。

## 区段（从上到下）

| 区段   | data-role（锚点）                                                            | 是什么                                                                                 | 谁给                             |
| ------ | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | -------------------------------- |
| 页面   | `page` / `page-scroll` / `page-content`                                      | `PageLayout` 根：页头 + 正文 + 状态态；`page-scroll` 是滚动层，`page-content` 是内容列 | zephyr-ui `PageLayout`           |
| 页头   | `page-heading` / `page-title` / `page-description` / `page-actions`          | 标题（h1）、说明、右侧动作区                                                           | `PageLayout`                     |
| 视图行 | `tabs` / `tablist` / `tab` / `tab-panel`                                     | 换视图的 Tabs（如会话 / 统计）：进地址                                                 | `Tabs`                           |
| 工具行 | `filters`（页面给）                                                          | 搜索 `input`、筛选 `select`、视图开关 `checkbox` / `switch`                            | 页面                             |
| 批量条 | `bulk-bar`（页面给）                                                         | 多选后出现：全选、已选计数、批量动作；出现时占位不跳                                   | 页面                             |
| 滚动区 | `list-scroll`（会话）/ `usage-scroll`（统计）                                | `scroll="none"` 时唯一滚动的层；状态态在它里面居中                                     | 页面                             |
| 列表组 | `list-group` / `list-group-head` / `list-group-body`                         | 分组头 + 行容器                                                                        | `ListGroup`                      |
| 行     | `list-row` / `list-row-head` / `list-row-body` / `tag`                       | leading（`checkbox`）/ 标题 + 摘要 / 行末动作                                          | `ListRow` + 页面                 |
| 分页   | `pagination` / `pagination-previous` / `pagination-link` / `pagination-next` | 页码、上下页、统计文字                                                                 | `Pagination`                     |
| 状态态 | `page-status` / `empty-state`                                                | 加载（`Spinner`）、空态、失败                                                          | `PageLayout` / `EmptyState`      |
| 浮层   | `toolbar` / `menu-item` / `alert-dialog` / `toast`                           | 浮层与反馈                                                                             | `Menu` / `AlertDialog` / `Toast` |

控件身份另有自己的 `data-role`（`button` / `icon-button` / `input` / `select` / `checkbox` / `switch` / …，见 [术语表](../GLOSSARY.md)）；页面自己的动作可以带 `data-action="<名>"`（如 `import` / `export-filtered`）。

## 属性词（改动说法）

- **宽档**：`column`（960 居中）/ `full`（撑满，去上限）。
- **滚动归属**：`content`（整页滚）/ `none`（页面不滚，只滚指定的 `list-scroll`）；分页贴底。
- **密度**：`sm` / `md`（控件高 28 / 32 / 36）。
- **间距**：`space.1..12` = 4..64px（页面 4/5 = 16/20；区内 2/3 = 8/12；行内 1/2 = 4/8）。
- **对齐**：左 / 右 / 居中 / 贴底 / 撑宽。
- **主次**：`primary`（主操作，黑底白字）/ `outline` / `ghost` / `danger`（危险动作）；一屏只留一个 primary。
- **可见性**：常驻 / hover 才显 / 折叠进 `Menu`（More）。
- **折行**：`nowrap` / `wrap`。
- **顺序**：说「谁在谁前 / 放最右」。

## 例子

- 「`page-actions` 主次：导入会话 primary，其余收 More；`导出筛选结果` 挪进 `filters` 最右。」
- 「`filters` 标签 inline、gap space.2；`显示子代理会话` 贴右。」
- 「`bulk-bar` 和 `filters` 同一行左边开始，别另起一行。」
- 「`list-row` meta 改 `icon-button`（归档 / 导出 / 删除）+ hover 才显。」
- 「`pagination` 居中贴底。」
- 「统计页维度行（总览 / 按模型 / 按会话）别和 `tabs` 两个蓝底线叠着——换 `SegmentedControl` 或降一档。」

## 怎么验证

- 按 `data-role` 取 `getBoundingClientRect()` 与截图（agent-browser）作证据：位置、高度、是否溢出、是否跳动。
- 验收时同一套词说回：「`filters` 高了」「`bulk-bar` 跳了」「`list-row` meta 太散」。
