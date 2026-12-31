// 「会话管理」页的样式补充：布局原语（`Row` / `Stack` / `Text`）与 zephyr-ui 组件表达不了的那几处——
// 视图 tab 行下沿的分隔线、页面正文列与列表滚动区的 flex/overflow、搜索框吃掉剩余宽度、行间分隔线与
// 空正文不占位、迁移 banner。颜色 / 间距 / 圆角一律 our vars。
import { globalStyle, style } from "@vanilla-extract/css";
import { vars } from "@morlay/zephyr-ui/theme/tokens";

/** 视图 tab 行（会话 / 统计）：下沿一条细线，选中条（tab 自己的 `::after`）压在它上面（同一位置）。
 *  线用 inset 阴影画在内容盒底部（背景层）：用 `border-block-end` 时它落在内容盒**下方**那 1px，实测
 *  选中条盖不住、视觉上错开成两条线（蓝条下面还露一条灰线）。 */
export const viewTabsStyle = style({
  boxShadow: `inset 0 -1px 0 ${vars.color.semantic.border.subtle}`,
});

// 页面用 `PageLayout` 的 `width="full"` + `scroll="none"`（撑满 + 只滚正文里的一层）：内容列自己就是 flex 列。
/** 页面正文列（Tabs 那一层以下）：吃掉内容列剩下的高度、自己不滚（滚动交给列表区）。 */
export const pageBodyStyle = style({ flex: "1 1 auto", minHeight: 0 });

/** 列表滚动区：吃掉剩下的高度并自己滚——Tabs / 工具行 / 批量条 / 分页都不随它动。 */
export const listScrollStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: vars.space["3"],
  flex: "1 1 auto",
  minHeight: 0,
  overflowY: "auto",
});

/** 列表区里的状态态（空 / 读取中）：在滚动区里居中，不把页面撑成整页滚动。 */
export const listStatusStyle = style({
  display: "flex",
  flex: "1 1 auto",
  minHeight: 0,
  alignItems: "center",
  justifyContent: "center",
  paddingBlock: vars.space["6"],
});

/** 搜索框：吃掉过滤行剩下的宽度（`Input` 的外壳自己带边框与圆角）。 */
export const searchInputStyle = style({ flex: "1 1 auto", minWidth: 0 });

// 清空搜索由右侧那个按钮负责，原生那个叉不要。
globalStyle(`${searchInputStyle} input::-webkit-search-cancel-button`, { display: "none" });

/** 列表行之间的分隔线：行自己（`ListRow`）的顶边线锚在组内第一行，外壳这一层是每行的直接兄弟。 */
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

/** 待迁移 banner：一条窄提示 + 一个直达动作，与过滤行同一层级的视觉重量。 */
export const bannerStyle = style({
  padding: `${vars.space["2"]} ${vars.space["3"]}`,
  border: `1px solid ${vars.color.semantic.border.warning}`,
  borderRadius: vars.radius.sm,
  background: vars.color.semantic.background.warning.subtle,
});
