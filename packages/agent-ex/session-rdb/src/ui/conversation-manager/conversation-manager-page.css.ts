// 「对话管理」页的样式补充：布局原语（`Row` / `Stack` / `Text`）表达不了的那几处——
// 过滤 chip、搜索行、迁移 banner、两处原生 checkbox 的对齐与列表区空态。颜色 / 间距 / 圆角一律走 our vars。
import { globalStyle, style } from "@vanilla-extract/css";
import { vars } from "@morlay/zephyr-ui/theme/tokens";

/** 过滤行：chip 组之间列间距 20、与列表之间 16（行内换行间距由 `Row` 的 `gap` 档给 8）。 */
export const filtersStyle = style({
  columnGap: vars.space["5"],
  marginBottom: vars.space["4"],
});

/** 过滤 chip：28px 胶囊，选中那档取 hover 填充 + 主标签色。 */
export const filterTabStyle = style({
  display: "inline-flex",
  flex: "none",
  alignItems: "center",
  height: 28,
  paddingInline: vars.space["3"],
  border: 0,
  borderRadius: vars.radius.full,
  cornerShape: "round",
  background: "transparent",
  color: vars.color.semantic.content.tertiary,
  font: "inherit",
  fontSize: vars.typography.fontSize.lg,
  lineHeight: vars.typography.lineHeight.lg,
  whiteSpace: "nowrap",
  cursor: "pointer",
  "@media": {
    "(hover: hover)": {
      selectors: {
        "&:hover": { background: vars.color.semantic.background.neutral.hover },
      },
    },
  },
});

/** 选中的 chip：hover 填充 + 主标签色。 */
export const filterTabActiveStyle = style({
  background: vars.color.semantic.background.neutral.hover,
  color: vars.color.semantic.content.primary,
});

/** 搜索行里的输入框：吃掉剩下的宽度（`Input` 的外壳自己带边框与圆角）。 */
export const searchInputStyle = style({ flex: "1 1 auto", minWidth: 0 });

// 清空搜索由右侧那个按钮负责，原生那个叉不要。
globalStyle(`${searchInputStyle} input::-webkit-search-cancel-button`, { display: "none" });

/** 列表区的空态（搜索结果为空这类）：只在列表位置上居中那一行字。 */
export const listStatusStyle = style({
  paddingBlock: vars.space["8"],
  textAlign: "center",
});

// 原生 checkbox 的两处对齐（zephyr-ui 的 `Checkbox` 是按钮形态、语义不同，这两处保留原生 input）：
// 「全选本页」是 checkbox + 文字，label 自己得是 inline-flex（外层 `Row` 管不到 label 内部）；
// 行上的裸 input 被父级 `Row` 的交叉轴 stretch 拉高，所以它要 align-self。
/** 「全选本页」的 label：横排居中（6→8），不被压缩。 */
export const selectAllStyle = style({
  display: "inline-flex",
  alignItems: "center",
  gap: vars.space["2"],
  flex: "none",
});

/** 行上的裸 checkbox：行里自己居中、不被压缩。 */
export const rowSelectStyle = style({
  alignSelf: "center",
  flex: "none",
  margin: 0,
});

/** 待迁移 banner：一条窄提示 + 一个直达动作，与过滤 chip 行同一层级的视觉重量。 */
export const bannerStyle = style({
  padding: `${vars.space["2"]} ${vars.space["3"]}`,
  border: `1px solid ${vars.color.semantic.border.warning}`,
  borderRadius: vars.radius.sm,
  background: vars.color.semantic.background.warning.subtle,
});
