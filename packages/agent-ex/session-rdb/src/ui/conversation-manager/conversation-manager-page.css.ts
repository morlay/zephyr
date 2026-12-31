// 「会话管理」页的样式补充：布局原语与 zephyr-ui 的骨架 / 语义部件表达不了的那几处——
// 行间分隔线与空正文不占位、待迁移 banner。
//
// 页面骨架与部件（页头 / 内容列 / 卡片 / 搜索条 / 标签组 / 列表头 / 内容区 / 分页）归 `PageLayout`、
// `ListContainer` 与 `ListHeader` / `ListContent` / `SearchBar` / `FilteredTags` / `Filters` / `SelectCheckbox`：
// 搜索框的外壳与内距在 `SearchBar` 的框上（输入走 `Input` 的 `bare` 档），页头的底线是 `PageLayout` 的。
// 颜色 / 间距 / 圆角一律 our vars。
import { globalStyle, style } from "@vanilla-extract/css";
import { vars } from "@morlay/zephyr-ui/theme/tokens";

/** 列表行之间的分隔线：行自己（`ListRow`）的顶边线锚在组内第一行，外壳这一层是每行的直接兄弟。
 *  统计视图（`UsageRow`）也挂这一格，两处行间线同一档。 */
export const rowItemStyle = style({
  selectors: {
    "& + &": { borderBlockStart: `1px solid ${vars.color.semantic.border.subtle}` },
  },
});

// 行本身（`ListRow`）：内容都在行头三槽里（选择 / 标题与标签 / 行操作），没有正文——而 `ListRow` 在没有
// 正文且不可展开时仍会画一段带上下内距的空 body（行白高 32px），这里让它不占位。
/** 行的类（挂到 `ListRow` 上，只为了下面那条空正文规则）。 */
export const rowStyle = style({});

globalStyle(`${rowStyle} > [data-role="list-row-body"]:empty`, { display: "none" });

/** 行末动作（归档 / 导出 / 删除）：行 hover 或行内聚焦时才显（只在 `@media (hover: hover)` 隐藏——
 *  触屏与无 hover 的设备常驻显示）。一行里三个 ghost 按钮常驻是噪声，动作在 hover 时出现就够了；
 *  `ListRow` 是 `data-role="list-row"` 的块，后代锚它（VE 的 selectors 不能写祖先，走 globalStyle）。 */
export const rowActionsStyle = style({
  "@media": {
    "(hover: hover)": { opacity: 0 },
  },
});

globalStyle(
  `[data-role="list-row"]:hover ${rowActionsStyle}, [data-role="list-row"]:focus-within ${rowActionsStyle}`,
  { opacity: 1 },
);

/** 待迁移 banner：一条窄提示 + 一个直达动作，与过滤行同一层级的视觉重量。 */
export const bannerStyle = style({
  padding: `${vars.space["2"]} ${vars.space["3"]}`,
  border: `1px solid ${vars.color.semantic.border.warning}`,
  borderRadius: vars.radius.sm,
  background: vars.color.semantic.background.warning.subtle,
});
