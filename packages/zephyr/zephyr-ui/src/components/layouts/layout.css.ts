// 布局原语共用的档位表：几何只有一套（间距 / 内距 / 文本档位），三个原语与消费方都从这份里取类名。
// 档位名 → 类名的查表在 `scales.ts`；这里只放几何（数值照 our 主题的 space / typography 刻度）。
import { style } from "@vanilla-extract/css";
import { vars } from "../../theme/tokens.ts";

/** 纵向列（交叉轴缺省撑满）。 */
export const stackStyle = style({
  display: "flex",
  flexDirection: "column",
  minWidth: 0,
});

/** 横向行（交叉轴居中）。 */
export const rowStyle = style({
  display: "flex",
  flexDirection: "row",
  alignItems: "center",
  minWidth: 0,
});

// 间距档：2/4 → space.1(4)、6/8 → space.2(8)、10/12 → space.3(12)、14/16 → space.4(16)、24 → space.6（4px 刻度）。
/** 间距 0。 */
export const gap0Style = style({ gap: 0 });
/** 间距档 2px（落 space.1 = 4px）。 */
export const gap2Style = style({ gap: vars.space["1"] });
/** 间距档 4px。 */
export const gap4Style = style({ gap: vars.space["1"] });
/** 间距档 6px（落 space.2 = 8px）。 */
export const gap6Style = style({ gap: vars.space["2"] });
/** 间距档 8px。 */
export const gap8Style = style({ gap: vars.space["2"] });
/** 间距档 10px（落 space.3 = 12px）。 */
export const gap10Style = style({ gap: vars.space["3"] });
/** 间距档 12px。 */
export const gap12Style = style({ gap: vars.space["3"] });
/** 间距档 14px（落 space.4 = 16px）。 */
export const gap14Style = style({ gap: vars.space["4"] });
/** 间距档 16px。 */
export const gap16Style = style({ gap: vars.space["4"] });
/** 题与题 / 页面块与块那一档（长表单的呼吸感）。 */
export const gap24Style = style({ gap: vars.space["6"] });
/** 两轴不同间距的一排（统计项：列间距 20、换行后的行间距 6→8）。 */
export const gapWideStyle = style({
  columnGap: vars.space["5"],
  rowGap: vars.space["2"],
});

// 交叉轴对齐：不写就是 `stretch`（列里子项撑满，行里子项等高）。
/** 交叉轴靠上。 */
export const alignStartStyle = style({ alignItems: "flex-start" });
/** 交叉轴居中。 */
export const alignCenterStyle = style({ alignItems: "center" });
/** 交叉轴靠下。 */
export const alignEndStyle = style({ alignItems: "flex-end" });

// 主轴分布：`between` 是「左列文本 + 右侧控件」那一行，`end` 是分页那种贴右。
/** 主轴两端分布。 */
export const justifyBetweenStyle = style({ justifyContent: "space-between" });
/** 主轴靠尾。 */
export const justifyEndStyle = style({ justifyContent: "flex-end" });
/** 主轴居中。 */
export const justifyCenterStyle = style({ justifyContent: "center" });

/** 一行放不下就换行（标签与按钮排）。 */
export const wrapStyle = style({ flexWrap: "wrap" });

/** 撑开：吃掉剩下的宽度并允许收缩（长文本因此不会把整行撑出去）。 */
export const growStyle = style({ flex: "1 1 auto", minWidth: 0 });

/** 贴右：把这一项推到行尾。 */
export const pushStyle = style({ marginLeft: "auto" });

/** 占满：整块页面的根（宽高都撑满，自己不滚——滚动交给里面的 `scroll` 那一层）。
 *  `min-height: 0` 不能少：flex 列里的子项默认 `min-height: auto` 等于内容最小高度，内容一长这一层就被撑高，
 *  里面的滚动层于是没有可滚的高度（长表单被 `overflow: hidden` 裁掉、滚不动）。 */
export const fillStyle = style({
  flex: "1 1 auto",
  boxSizing: "border-box",
  width: "100%",
  height: "100%",
  minHeight: 0,
  overflow: "hidden",
});

/** 滚动区：吃掉剩下的高度，内容长了它自己滚（flex 子项默认 `min-height: auto` 不缩不滚）。 */
export const scrollStyle = style({
  flex: "1 1 auto",
  minHeight: 0,
  overflowY: "auto",
});

/** 列表（`as="ul"` 时）：去掉列表标记与内距。 */
export const plainStyle = style({
  margin: 0,
  padding: 0,
  listStyle: "none",
});

// 内距档：上下对称——不对称的内距会让里面的行看着不在卡片中线（旧实现里的 4/8 与 8/4 就是这么偏的）。
/** 不留内距。 */
export const padNoneStyle = style({ padding: 0 });
/** 模式卡片那档（8/12）。 */
export const padCardStyle = style({ padding: `${vars.space["2"]} ${vars.space["3"]}` });
/** 卡片内容那档（8/0）。 */
export const padBodyStyle = style({ padding: `${vars.space["2"]} 0` });
/** 页面根那一档（28/32）。 */
export const padPageStyle = style({ padding: `${vars.space["7"]} ${vars.space["8"]}` });
/** 列表里的一行卡片（10/12 → 12/12）。 */
export const padRowStyle = style({ padding: vars.space["3"] });
/** 居中的提示块（加载中 / 阻塞提示：32/40）。 */
export const padBlockingStyle = style({
  padding: `${vars.space["8"]} ${vars.space["10"]}`,
});

// 文本档：字号 / 行高 / 颜色 / 字重 / 等宽 / 截断 / 等宽数字。
/** 文本节点的边距复位。 */
export const textBaseStyle = style({ margin: 0 });
/** 字号档 11/16。 */
export const sizeXsStyle = style({
  fontSize: vars.typography.fontSize.xs,
  lineHeight: vars.typography.lineHeight.xs,
});
/** 字号档 12/18。 */
export const sizeSmStyle = style({
  fontSize: vars.typography.fontSize.sm,
  lineHeight: vars.typography.lineHeight.md,
});
/** 字号档 13/20。 */
export const sizeMdStyle = style({
  fontSize: vars.typography.fontSize.md,
  lineHeight: vars.typography.lineHeight.lg,
});
/** 字号档 14/24。 */
export const sizeBaseStyle = style({
  fontSize: vars.typography.fontSize.lg,
  lineHeight: vars.typography.lineHeight.xl,
});
/** 字号档 16/24。 */
export const sizeLgStyle = style({
  fontSize: vars.typography.fontSize.xl,
  lineHeight: vars.typography.lineHeight.xl,
});
/** 主文本色。 */
export const tonePrimaryStyle = style({ color: vars.color.semantic.content.primary });
/** 二级字色。 */
export const toneSecondaryStyle = style({ color: vars.color.semantic.content.secondary });
/** 三级字色。 */
export const toneTertiaryStyle = style({ color: vars.color.semantic.content.tertiary });
/** 失败提示那一档（our 语义错误色；上游主题里的 label-error 是同一个语义位）。 */
export const toneDangerStyle = style({ color: vars.color.semantic.content.danger });
/** 中粗（500）。 */
export const weightMediumStyle = style({ fontWeight: vars.typography.fontWeight.medium });
/** 半粗（600）。 */
export const strongStyle = style({ fontWeight: vars.typography.fontWeight.semibold });
/** 等宽（诊断行、配置值那类文本）。 */
export const monoStyle = style({
  fontFamily: vars.typography.fontFamily.mono,
  wordBreak: "break-all",
});
/** 一行放不下就省略号截断。 */
export const truncateStyle = style({
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});
/** 数字等宽（计数、分页这类会跳动的数值）。 */
export const tabularStyle = style({ fontVariantNumeric: "tabular-nums" });

/** 卡片底座：边框 + 圆角 + 底色（列表里的一行、用量块）。内距由 `pad` 档给。
 *  圆角走 token（radius.lg = 12px）：字面量在 corner-shape 引擎上不随缩放档放大。 */
export const boxedStyle = style({
  border: `1px solid ${vars.color.semantic.border.subtle}`,
  borderRadius: vars.radius.lg,
  background: vars.color.semantic.background.base,
});

/** 不被压缩：页头、动作排这类固定项（内容变长时它们不该被压成 min-content）。 */
export const fixedStyle = style({ flex: "none" });

/** 窄列：会话消息那一列。上游以宽度轴的比例表达 525px 上限（525/748 ≈ 0.702）；
 *  748px 的兜底覆盖「挂在会话列之外」的挂载（此时 `--dsh-chat-content-width` 不在——业务包内联写）。 */
export const narrowStyle = style({
  minWidth: 0,
  maxWidth: "min(calc(var(--dsh-chat-content-width, 748px) * 0.702), 82%)",
});

/** 搜索框那一档宽度（列表与设置面的搜索行）。 */
export const wSearchStyle = style({
  width: 360,
  maxWidth: "100%",
  flex: "none",
});
