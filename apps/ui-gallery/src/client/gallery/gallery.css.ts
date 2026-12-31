// gallery 文档站的版式：顶栏、左侧导航、主内容列、右侧 TOC、目录卡片、详情分节与上下页。
// 组件示例卡片自己的样式在 zephyr-ui 的 `__examples__` 里（examples 自带，不反向依赖 app）。
// 颜色 / 描边 / 圆角 / 间距 / 字号一律走 our 主题 token（`vars.*`）；判据 `gallery-styles.spec.ts`。
import { globalStyle, style } from "@vanilla-extract/css";
import { vars } from "@morlay/zephyr-ui/theme";

/** 顶栏高度（px）：粘性列的 `top` 与锚点的 `scroll-margin-top` 都按它算。 */
const TOPBAR_HEIGHT = 56;

/** 粘性列（侧栏 / TOC）的顶距 = 顶栏 + 16px 缝。 */
const STICKY_TOP = TOPBAR_HEIGHT + 16;

/** 粘性列的最大高（一屏高减去顶栏与上下的缝）。 */
const STICKY_MAX_HEIGHT = `calc(100vh - ${String(STICKY_TOP)}px)`;

/**
 * 整页根：纵向排（顶栏 + 三栏），自己就是滚动容器。
 *
 * 为什么自己滚：上层 Frame 的中栏是 `overflow: hidden` 的一列（页面自己滚是它的约定），
 * 所以这里 `flex: 1` 吃掉中栏整屏高、`overflow-y: auto` 承载长出视口的内容——不这样写内容会被裁掉
 * 且滚不动（顶栏 / 侧栏 / TOC 的 sticky 都是相对这个滚动容器算的，照旧生效）。
 */
export const appStyle = style({
  display: "flex",
  flexDirection: "column",
  flex: 1,
  minHeight: 0,
  minWidth: 0,
  overflowY: "auto",
  boxSizing: "border-box",
  background: vars.color.semantic.background.base,
  color: vars.color.semantic.content.primary,
  fontFamily: vars.typography.fontFamily.sans,
  fontSize: vars.typography.fontSize.lg,
  lineHeight: vars.typography.lineHeight.lg,
});

/** 顶栏：粘在页顶、高 56、底边一根线（站名 + 一级导航 + 主题工具）。 */
export const topbarStyle = style({
  position: "sticky",
  top: 0,
  zIndex: vars.zIndex.sticky,
  display: "flex",
  alignItems: "center",
  gap: vars.space["5"],
  height: TOPBAR_HEIGHT,
  // 顶栏不参与 `flex` 收缩：整页根是滚动容器，内容长出视口时别的项可以挤，但顶栏必须一直是 56 高。
  flexShrink: 0,
  boxSizing: "border-box",
  paddingLeft: vars.space["5"],
  paddingRight: vars.space["5"],
  borderBottom: `1px solid ${vars.color.semantic.border.subtle}`,
  background: vars.color.semantic.background.base,
  "@media": {
    "(max-width: 820px)": {
      gap: vars.space["2"],
      paddingLeft: vars.space["3"],
      paddingRight: vars.space["3"],
    },
  },
});

/** 站名（点回概览）：16/24 半粗紧字距。 */
export const brandStyle = style({
  fontSize: vars.typography.fontSize.xl,
  lineHeight: vars.typography.lineHeight.xl,
  fontWeight: vars.typography.fontWeight.semibold,
  letterSpacing: vars.typography.letterSpacing.tight,
  color: vars.color.semantic.content.primary,
  textDecoration: "none",
  whiteSpace: "nowrap",
});

/** 顶栏的一级导航（一排链接）。 */
export const topnavStyle = style({
  display: "flex",
  alignItems: "center",
  gap: vars.space["1"],
  "@media": {
    "(max-width: 820px)": { gap: 0 },
  },
});

/** 顶栏导航链接（当前页另加 {@link topnavLinkActiveStyle}）。 */
export const topnavLinkStyle = style({
  display: "inline-flex",
  alignItems: "center",
  padding: `${vars.space["1"]} ${vars.space["3"]}`,
  borderRadius: vars.radius.sm,
  fontSize: vars.typography.fontSize.lg,
  lineHeight: vars.typography.lineHeight.lg,
  color: vars.color.semantic.content.secondary,
  textDecoration: "none",
  whiteSpace: "nowrap",
  selectors: {
    "&:hover": {
      background: vars.color.semantic.background.neutral.hover,
      color: vars.color.semantic.content.primary,
    },
  },
});

/** 导航链接的当前态（`aria-current="page"` 的那一条）。 */
export const topnavLinkActiveStyle = style({
  color: vars.color.semantic.content.primary,
  background: vars.color.semantic.background.neutral.subtle,
  fontWeight: vars.typography.fontWeight.medium,
});

/** 顶栏右侧的主题工具（只有主题偏好分段控件：平台档的开关留在 `/theming` 的「外观」节）。 */
export const topbarToolsStyle = style({
  marginLeft: "auto",
  display: "flex",
  alignItems: "center",
  gap: vars.space["2"],
});

/**
 * 顶栏与主题页共用的紧凑主题偏好分段：按内容宽（覆盖组件自带的等宽列）、段高 24、内距 8、字号 13。
 *
 * 组件的 `segmentControlStyle` 是等宽列（最大的那一段把每段都撑到同样宽），三段合起来 ~300px 像一块砖；
 * 这里用 `globalStyle` 加特异性（`[data-role]` 属性多一个类级位、`button` 多一个元素位）把列宽改成按内容宽，
 * 再收内距与段高 —— 总宽 ≤ ~180px。用 `globalStyle` 而不是 `& button`：vanilla-extract 的 `selectors`
 * 只许写修饰 `&` 的选择器（报错原文就这么要求）。
 */
export const preferenceCompactStyle = style({ width: "fit-content" });

// 等宽列 → 按内容宽（段数 × 各段自己的字数）。
globalStyle(`${preferenceCompactStyle}[data-role="segmented-control"]`, {
  gridAutoColumns: "max-content",
});

// 段本身收紧：高 24（默认 28）、横内距 8（默认 16）、字号 13（默认就是 md，写死一份免得跟随组件变）。
globalStyle(`${preferenceCompactStyle} > button`, {
  height: "24px",
  paddingLeft: vars.space["2"],
  paddingRight: vars.space["2"],
  fontSize: vars.typography.fontSize.md,
});

/** 三栏网格的底：居中、最大 1280（侧栏 / 主内容 / TOC 的列宽在下面两个类里）。 */
const layoutBaseStyle = style({
  display: "grid",
  alignItems: "start",
  gap: vars.space["8"],
  width: "100%",
  maxWidth: 1280,
  marginLeft: "auto",
  marginRight: "auto",
  boxSizing: "border-box",
  paddingLeft: vars.space["6"],
  paddingRight: vars.space["6"],
  paddingTop: vars.space["6"],
  paddingBottom: vars.space["12"],
});

/** 三栏（侧栏 240 / 主内容 / TOC 200）：`1080px` 以下去掉 TOC 列，`820px` 以下收成单列。 */
export const layoutStyle = style([
  layoutBaseStyle,
  {
    gridTemplateColumns: "240px minmax(0, 1fr) 200px",
    "@media": {
      // 窄屏先去 TOC：主内容与侧栏仍两列（TOC 的 `tocStyle` 同档隐藏）。
      "(max-width: 1080px)": { gridTemplateColumns: "240px minmax(0, 1fr)" },
      // 再窄就收成单列：侧栏不粘、跟页面一起滚（`sidebarStyle` 同档改 static）。
      "(max-width: 820px)": { gridTemplateColumns: "minmax(0, 1fr)" },
    },
  },
]);

/** 两栏（侧栏 240 / 主内容，没有 TOC 的页）：`820px` 以下收成单列。 */
export const layoutNoTocStyle = style([
  layoutBaseStyle,
  {
    gridTemplateColumns: "240px minmax(0, 1fr)",
    "@media": {
      "(max-width: 820px)": { gridTemplateColumns: "minmax(0, 1fr)" },
    },
  },
]);

/** 左侧导航：粘在顶栏下、独立滚动（`820px` 以下不粘，跟页面一起滚）。 */
export const sidebarStyle = style({
  position: "sticky",
  top: STICKY_TOP,
  alignSelf: "start",
  display: "flex",
  flexDirection: "column",
  gap: vars.space["5"],
  maxHeight: STICKY_MAX_HEIGHT,
  overflow: "auto",
  boxSizing: "border-box",
  "@media": {
    "(max-width: 820px)": {
      position: "static",
      maxHeight: "none",
      overflow: "visible",
    },
  },
});

/** 侧栏的一个分组（纵向排：分组标题 + 条目）。 */
export const sidebarGroupStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: vars.space["1"],
});

/** 侧栏顶部的搜索框（原生 `input[type=search]`）：粘在侧栏滚动容器顶上，滚条目时它不跟着滚走。 */
export const sidebarSearchStyle = style({
  position: "sticky",
  top: 0,
  zIndex: 1,
  width: "100%",
  boxSizing: "border-box",
  padding: `${vars.space["1"]} ${vars.space["2"]}`,
  border: `1px solid ${vars.color.semantic.border.subtle}`,
  borderRadius: vars.radius.sm,
  background: vars.color.semantic.background.base,
  color: vars.color.semantic.content.primary,
  fontFamily: "inherit",
  fontSize: vars.typography.fontSize.md,
  lineHeight: vars.typography.lineHeight.md,
  selectors: {
    "&::placeholder": { color: vars.color.semantic.content.tertiary },
    "&:hover": { borderColor: vars.color.semantic.border.default },
    "&:focus-visible": {
      outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
      outlineOffset: vars.focusRing.offset,
      borderColor: vars.color.semantic.border.default,
    },
  },
});

/** 侧栏搜索没命中时的提示（与侧栏条目同一份内距）。 */
export const sidebarEmptyStyle = style({
  padding: `${vars.space["1"]} ${vars.space["2"]}`,
  fontSize: vars.typography.fontSize.sm,
  lineHeight: vars.typography.lineHeight.sm,
  color: vars.color.semantic.content.tertiary,
});

/** 侧栏的分组标题（指南 / 组件 / 布局原语）。 */
export const sidebarGroupTitleStyle = style({
  padding: `${vars.space["1"]} ${vars.space["2"]}`,
  fontSize: vars.typography.fontSize.sm,
  lineHeight: vars.typography.lineHeight.sm,
  fontWeight: vars.typography.fontWeight.medium,
  color: vars.color.semantic.content.tertiary,
});

/** 侧栏条目（链接，单行截断）。 */
export const sidebarLinkStyle = style({
  display: "block",
  padding: `${vars.space["1"]} ${vars.space["2"]}`,
  borderRadius: vars.radius.sm,
  fontSize: vars.typography.fontSize.md,
  lineHeight: vars.typography.lineHeight.md,
  color: vars.color.semantic.content.secondary,
  textDecoration: "none",
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
  selectors: {
    "&:hover": {
      background: vars.color.semantic.background.neutral.hover,
      color: vars.color.semantic.content.primary,
    },
  },
});

/** 侧栏条目的当前态（`aria-current="page"` 的那一条）。 */
export const sidebarLinkActiveStyle = style({
  color: vars.color.semantic.content.primary,
  background: vars.color.semantic.background.neutral.subtle,
  fontWeight: vars.typography.fontWeight.medium,
});

/** 主内容列（`<main>`）：网格里不被长内容撑破。 */
export const mainStyle = style({ minWidth: 0 });

/** 主内容的常用宽档（题区、分节、目录卡片都在这一列里）。 */
export const mainNarrowStyle = style({ maxWidth: 820 });

/** 主内容的宽档：主题页的 token 表要宽一些。 */
export const mainWideStyle = style({ maxWidth: 960 });

/** 页面身份容器（`data-role="gallery-page"`）：题区与各节的纵向排（32px 缝）。 */
export const pageStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: vars.space["8"],
});

/** 右侧「本页目录」：粘在顶栏下、独立滚动；`1080px` 以下隐藏。 */
export const tocStyle = style({
  position: "sticky",
  top: STICKY_TOP,
  alignSelf: "start",
  display: "flex",
  flexDirection: "column",
  gap: vars.space["1"],
  maxHeight: STICKY_MAX_HEIGHT,
  overflow: "auto",
  "@media": {
    "(max-width: 1080px)": { display: "none" },
  },
});

/** TOC 的标题（「本页目录」）。 */
export const tocTitleStyle = style({
  padding: `0 ${vars.space["2"]}`,
  fontSize: vars.typography.fontSize.xs,
  lineHeight: vars.typography.lineHeight.xs,
  fontWeight: vars.typography.fontWeight.medium,
  color: vars.color.semantic.content.tertiary,
});

/** TOC 的一条锚点链接。 */
export const tocLinkStyle = style({
  display: "block",
  padding: `${vars.space["1"]} ${vars.space["2"]}`,
  borderRadius: vars.radius.sm,
  fontSize: vars.typography.fontSize.md,
  lineHeight: vars.typography.lineHeight.md,
  color: vars.color.semantic.content.secondary,
  textDecoration: "none",
  selectors: {
    "&:hover": {
      color: vars.color.semantic.content.primary,
      background: vars.color.semantic.background.neutral.hover,
    },
  },
});

/** 目录页的卡片网格（`repeat(auto-fill, minmax(220px, 1fr))`）。 */
export const cardGridStyle = style({
  display: "grid",
  gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
  gap: vars.space["3"],
});

/** 一张组件卡片（可点击的 `<a>`：描边 subtle、浅底、悬停换底）。 */
export const cardStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: vars.space["1"],
  padding: vars.space["4"],
  border: `1px solid ${vars.color.semantic.border.subtle}`,
  borderRadius: vars.radius.lg,
  background: vars.color.semantic.background.surface,
  color: vars.color.semantic.content.primary,
  textDecoration: "none",
  boxSizing: "border-box",
  selectors: {
    "&:hover": {
      background: vars.color.semantic.background.neutral.hover,
      borderColor: vars.color.semantic.border.default,
    },
    "&:focus-visible": {
      outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
      outlineOffset: vars.focusRing.offset,
    },
  },
});

/** 卡片上的组件名（16/24 半粗）。 */
export const cardNameStyle = style({
  fontSize: vars.typography.fontSize.xl,
  lineHeight: vars.typography.lineHeight.xl,
  fontWeight: vars.typography.fontWeight.semibold,
  letterSpacing: vars.typography.letterSpacing.tight,
  color: vars.color.semantic.content.primary,
});

/** 卡片上的一句话描述（13/18 二级字色）：卡片高度锁在两行，超出的裁掉（`max-height` 而不是 `line-clamp`：后者要的 `-webkit-box-orient` 已被弃用）。 */
export const cardDescriptionStyle = style({
  overflow: "hidden",
  maxHeight: `calc(${vars.typography.lineHeight.md} * 2)`,
  fontSize: vars.typography.fontSize.md,
  lineHeight: vars.typography.lineHeight.md,
  color: vars.color.semantic.content.secondary,
});

/** 页头区（面包屑 + h1 + 一句话描述 + meta 的纵向排）。 */
export const detailHeaderStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: vars.space["2"],
});

/** 页里的面包屑一行（「组件 / Button」）。 */
export const breadcrumbStyle = style({
  display: "flex",
  alignItems: "center",
  gap: vars.space["2"],
  fontSize: vars.typography.fontSize.sm,
  lineHeight: vars.typography.lineHeight.sm,
  color: vars.color.semantic.content.tertiary,
});

/** 面包屑里的链接（回组件目录）。 */
export const breadcrumbLinkStyle = style({
  color: vars.color.semantic.content.secondary,
  textDecoration: "none",
  selectors: {
    "&:hover": { color: vars.color.semantic.content.primary },
  },
});

/** 面包屑里的分隔符。 */
export const breadcrumbSepStyle = style({
  color: vars.color.semantic.content.tertiary,
});

/** 页标题（h1）的字号 / 行高（px）：比 h2（20/28）高一档，和正文拉开层级。 */
const PAGE_TITLE_FONT_SIZE = 32;
const PAGE_TITLE_LINE_HEIGHT = 40;

/** 页标题（h1：32/40 半粗紧字距）。 */
export const pageTitleStyle = style({
  margin: 0,
  fontSize: `${String(PAGE_TITLE_FONT_SIZE)}px`,
  lineHeight: `${String(PAGE_TITLE_LINE_HEIGHT)}px`,
  fontWeight: vars.typography.fontWeight.semibold,
  letterSpacing: vars.typography.letterSpacing.tight,
  color: vars.color.semantic.content.primary,
});

/** 标题下的一句话描述 / 简介段（14/20 二级字色）。 */
export const leadStyle = style({
  margin: 0,
  fontSize: vars.typography.fontSize.lg,
  lineHeight: vars.typography.lineHeight.lg,
  color: vars.color.semantic.content.secondary,
});

/** 标题下的小字 meta（分类 · 地址段）。 */
export const metaStyle = style({
  margin: 0,
  fontSize: vars.typography.fontSize.sm,
  lineHeight: vars.typography.lineHeight.sm,
  color: vars.color.semantic.content.tertiary,
});

/** 一个分节（`<section id>`）：h2 + 内容；锚点跳转时给顶栏留位。 */
export const sectionStyle = style({
  display: "flex",
  flexDirection: "column",
  gap: vars.space["3"],
  scrollMarginTop: STICKY_TOP,
});

/** 分节标题（h2：20/28 半粗紧字距）。 */
export const sectionTitleStyle = style({
  margin: 0,
  fontSize: vars.typography.fontSize["2xl"],
  lineHeight: vars.typography.lineHeight["2xl"],
  fontWeight: vars.typography.fontWeight.semibold,
  letterSpacing: vars.typography.letterSpacing.tight,
  color: vars.color.semantic.content.primary,
});

/** 详情页底部的上下页：一行轻量文档翻页（左「上一个」、右「下一个」），只有一条顶边线。 */
export const pagerStyle = style({
  display: "flex",
  alignItems: "center",
  gap: vars.space["3"],
  paddingTop: vars.space["6"],
  borderTop: `1px solid ${vars.color.semantic.border.subtle}`,
});

/** 上下页的一块（透明底的一行链接：方向标签 + 组件名；hover 才给浅底）。 */
export const pagerLinkStyle = style({
  display: "flex",
  alignItems: "center",
  gap: vars.space["2"],
  minWidth: 0,
  padding: `${vars.space["2"]} ${vars.space["3"]}`,
  borderRadius: vars.radius.sm,
  background: "transparent",
  color: vars.color.semantic.content.primary,
  textDecoration: "none",
  selectors: {
    "&:hover": {
      background: vars.color.semantic.background.neutral.hover,
    },
    "&:focus-visible": {
      outline: `${vars.focusRing.width} solid ${vars.focusRing.color}`,
      outlineOffset: vars.focusRing.offset,
    },
  },
});

/** 上下页里靠右的那块（下一个：贴着右边界）。 */
export const pagerNextStyle = style({
  marginLeft: "auto",
  justifyContent: "flex-end",
});

/** 上下页的方向标签（12/16 三级字色，不换行）。 */
export const pagerDirectionStyle = style({
  fontSize: vars.typography.fontSize.sm,
  lineHeight: vars.typography.lineHeight.sm,
  color: vars.color.semantic.content.tertiary,
  whiteSpace: "nowrap",
});

/** 上下页里的组件名（14/20 中粗主字色；长了就截断成一行）。 */
export const pagerNameStyle = style({
  minWidth: 0,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
  fontSize: vars.typography.fontSize.lg,
  lineHeight: vars.typography.lineHeight.lg,
  fontWeight: vars.typography.fontWeight.medium,
  color: vars.color.semantic.content.primary,
});

/** 场景里撑满宽度的控件（列表组 / 字段那一列）。 */
export const blockStyle = style({ width: "100%" });
