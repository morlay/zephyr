// 列表页骨架（固定顶区 + 唯一滚动区 + 固定底区）—— 整体是**一张卡片**（对齐 GitHub PR 列表那副形态）：
// 一整块 1px 描边 + 12px 圆角的卡片，卡片顶部是浅灰底的工具区（底边一条分隔线），中间是紧贴的行
// （行间线由行 / 分组自己画），底部是分页条（顶边一条分隔线）。
// 几何口径与 `PageLayout.css.ts` 同形：token 写 our 变量名（`var(--zui-*)`）的字面量（`src/ui` 面不引
// `src/theme`，面矩阵 / 面入口判据拦着），名字正确性由 `theme/__tests__/tokens.spec.ts` 的
// 「ui 面样式表的 `--zui-*` 都在契约里」钉住。
import { globalStyle, style } from "@vanilla-extract/css";

/** 根 = 卡片：吃掉父层给的高度（`flex: 1 1 auto`），自己是 flex 列、自己不滚（滚动交给里面的滚动区）；
 *  1px 描边 + 12px 圆角（与 `ListGroup` 同档）+ base 底 + `overflow: hidden` 让顶区 / 底区被圆角裁切；
 *  段与段之间不空缝（`gap: 0`）——它们在同一张卡片里。 */
export const rootStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: 0,
  flex: "1 1 auto",
  minHeight: 0,
  minWidth: 0,
  boxSizing: "border-box",
  border: "1px solid var(--zui-color-semantic-border-subtle)",
  borderRadius: "var(--zui-radius-lg)",
  background: "var(--zui-color-semantic-background-base)",
  overflow: "hidden",
});

/** 卡片头部（工具行 / 批量条 / banner 那块浅灰区）：不随列表滚、不被压缩；12 / 16 内距、
 *  浅灰底（`background.subtle`，参考图 #f6f8fa 那一档）+ 底边一条分隔线（与下面第一行分隔）。 */
export const headerStyle = style({
  flex: "none",
  minWidth: 0,
  display: "flex",
  flexDirection: "column",
  gap: "var(--zui-space-3)",
  padding: "var(--zui-space-3) var(--zui-space-4)",
  background: "var(--zui-color-semantic-background-subtle)",
  borderBottom: "1px solid var(--zui-color-semantic-border-subtle)",
});

/** 滚动区：**唯一**滚动层——吃掉剩下的高度（`minHeight: 0`）并自己滚；卡片里的行紧贴（`gap: 0`），
 *  行间线由行 / 分组自己画（不露卡片底）。 */
export const scrollStyle = style({
  flex: "1 1 auto",
  minHeight: 0,
  overflowY: "auto",
  display: "flex",
  flexDirection: "column",
  gap: 0,
});

/** 卡片底部（分页）：贴底、不被压缩；8 / 16 内距 + 顶边一条分隔线 + base 底（与列表行区分开）。 */
export const footerStyle = style({
  flex: "none",
  minWidth: 0,
  display: "flex",
  flexDirection: "column",
  gap: "var(--zui-space-2)",
  padding: "var(--zui-space-2) var(--zui-space-4)",
  borderTop: "1px solid var(--zui-color-semantic-border-subtle)",
  background: "var(--zui-color-semantic-background-base)",
});

/** 滚动区里的状态态（空 / 加载 / 失败）：在滚动区里居中，不把页面撑成整页滚动；卡片在外面包着，
 *  它自己不画边框 / 背景。 */
export const statusStyle = style({
  display: "flex",
  flex: "1 1 auto",
  minHeight: 0,
  alignItems: "center",
  justifyContent: "center",
  paddingBlock: "var(--zui-space-6)",
});

// 卡片里的 `ListGroup` 不重复卡片底盘：`ListGroup` 自己带描边 + `radius.lg` + base 底 + `overflow: hidden`，
// 放进卡片里会成「卡中卡」。这里把它的外框抹平（分组头的浅底 / 底线与行间线保留）；单独用的 `ListGroup`
// 仍是卡片（不改它自己）。锚点用根类名 + 它自带的 `data-role="list-group"`（特异性高于它那一格类）。
globalStyle(`${rootStyle} [data-role="list-group"]`, {
  border: 0,
  borderRadius: 0,
  background: "transparent",
});
