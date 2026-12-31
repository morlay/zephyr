// 独立页面容器（`main` 里的一整页）：对齐上游一级页面（PluginManagerPage 的 workspace 形态）的骨架——
// 占满 `main`、52px 页头与窗口 chrome 同行、960px 居中内容列、状态态整屏居中。
// 几何口径来自上游 `ui-plugin-manager/PluginManagerPage.module.css` 与 `MyPluginsWorkspace.module.css`。
// 上游那几条按平台 / 侧栏姿态写的祖先选择器（macOS 交通灯与 `shell.leading` 控件占位）用 `globalStyle` 锚类名。
//
// token 写 our 变量名（`var(--zui-*)`）的字面量：`src/ui` 面不许引 `src/theme`（面矩阵 ui → root 违规，
// 包名出口也只许 `/contract` 与 `/endpoint`）；名字对不对由 `theme/__tests__/tokens.spec.ts` 的
// 「ui 面样式表的 --zui-* 都在契约里」钉住。
import { globalStyle, style } from "@vanilla-extract/css";

/** 页面根：占满 `main`，自己不滚（滚动交给里面的滚动层）。 */
export const pageStyle = style({
  display: "flex",
  flexDirection: "column",
  width: "100%",
  height: "100%",
  minWidth: 0,
  minHeight: 0,
  overflow: "hidden",
  color: "var(--zui-color-semantic-content-primary)",
  background: "var(--zui-color-semantic-background-base)",
  fontSize: "var(--zui-typography-font-size-lg)",
  lineHeight: "var(--zui-typography-line-height-xl)",
});

/** 页头（一列：第一行是标题 + 动作的 Row，第二行是可选的附属行）：底色与底线。
 *  底线挂在这一列的底边——有附属行（视图 tabs / 页内导航）时它就是附属行与内容列的交界。 */
export const headerStyle = style({
  flex: "none",
  boxSizing: "border-box",
  background: "var(--zui-color-semantic-background-base)",
  borderBottom: "0.5px solid var(--zui-color-semantic-border-strong)",
});

/** 页头第一行（左标题 + 右动作，12px 缝，36px 起高）：52px 行 = 8px 上下内距 + 36px 内容行，
 *  与 macOS 交通灯 / `shell.leading` 控件同一行；整行标 `data-window-drag`，它就是窗口的拖动区。 */
export const barRowStyle = style({
  boxSizing: "border-box",
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: "var(--zui-space-3)",
  minHeight: 36,
  padding: "var(--zui-space-2) var(--zui-space-4)",
});

/** 页头标题（16/24/500，上游 `.pageBarWorkspace .pageTitle` 那一档）。 */
export const titleStyle = style({
  flex: "0 1 auto",
  minWidth: 0,
  margin: 0,
  fontSize: "var(--zui-typography-font-size-xl)",
  lineHeight: "var(--zui-typography-line-height-xl)",
  fontWeight: "var(--zui-typography-font-weight-medium)",
});

/** 页头的动作区（右边那一群按钮）：不收缩、可换行、贴右。 */
export const actionsStyle = style({
  display: "flex",
  flex: "none",
  flexWrap: "wrap",
  alignItems: "center",
  justifyContent: "flex-end",
  gap: "var(--zui-space-2) var(--zui-space-4)",
  whiteSpace: "nowrap",
});

// macOS 侧栏收起 / 抽屉时，窗口按钮与 `shell.leading` 控件盖在中间列上：页头让出同一条宽度
// （上游是 `--dsh-frame-leading-clearance + 8px`；本地补丁删掉了那个继承变量，按祖先属性直接写，
// 与 ConversationRoot 的 titleRow 同一套写法）。
globalStyle(`[data-platform="darwin"] [data-sidebar-collapsed] .${barRowStyle}`, {
  paddingInlineStart: 168,
});
globalStyle(`[data-platform="darwin"][data-fullscreen] [data-sidebar-collapsed] .${barRowStyle}`, {
  paddingInlineStart: 92,
});
globalStyle(`[data-platform="darwin"] [data-sidebar-drawer] .${barRowStyle}`, {
  paddingInlineStart: 168,
});
globalStyle(`[data-platform="darwin"][data-fullscreen] [data-sidebar-drawer] .${barRowStyle}`, {
  paddingInlineStart: 92,
});
globalStyle(`html:not([data-platform]) [data-sidebar-drawer] .${barRowStyle}`, {
  paddingInlineStart: 56,
});

/** 滚动层：吃掉剩下的高度，滚动条贴着页面右缘。上游的滚动条尺寸变量（`--dsh-scrollbar-width` /
 *  `--dsh-scrollbar-thumb-border`）在这里覆盖成 9px 轨道、2px thumb 内缩——它们由上游
 *  `ui-theme/src/styles/scrollbar.css` 消费，是跨文件的运行时契约。 */
export const scrollStyle = style({
  flex: "1 1 auto",
  minHeight: 0,
  overflowY: "auto",
  scrollbarGutter: "stable",
  vars: {
    "--dsh-scrollbar-width": "9px",
    "--dsh-scrollbar-thumb-border": "2px",
  },
});

/** 滚动层的「不滚」档（`scroll="none"`）：这一层变纯布局（flex 列、不给滚动），正文区自己撑满、滚动交给正文里的一层。 */
export const scrollNoneStyle = style({
  display: "flex",
  flexDirection: "column",
  overflowY: "hidden",
});

/** 内容列：960px 上限 + 两侧 clamp(24px,4vw,48px) 内距、顶部 44px→48px、底部 48px
 *  （上游 workspace 的 44/40/40 与单列页的 clamp 内距合并成一份）。 */
export const contentStyle = style({
  display: "flex",
  flexDirection: "column",
  boxSizing: "border-box",
  width: "100%",
  maxWidth: "calc(960px + 2 * clamp(24px, 4vw, 48px))",
  minHeight: "100%",
  margin: "0 auto",
  padding: "var(--zui-space-11) clamp(24px, 4vw, 48px) var(--zui-space-11)",
  "@media": {
    "(max-width: 767px)": {
      paddingInline: "var(--zui-space-5)",
    },
  },
});

/** 内容列的「撑满」档（`width="full"`）：没有 960 上限、内距收紧（16/20，比单列页的 48 小一档）。
 *  定义在 `contentStyle` 之后：同特异性的两组内距以这一份为准。 */
export const contentFullStyle = style({
  maxWidth: "none",
  margin: 0,
  padding: "var(--zui-space-4) var(--zui-space-5)",
  "@media": {
    "(max-width: 767px)": {
      paddingInline: "var(--zui-space-4)",
    },
  },
});

/** 页头的第二行（视图 tabs / 页内导航）：不自己画底色 / 底线（底线是页头那一列的），
 *  左右内距与内容列对齐（`contentStyle`：`clamp(24px, 4vw, 48px)` / 窄屏 20），上留 8px（与标题行隔 16px）；
 *  下不留内距——它紧贴页头底线，tabs 的下沿细线与选中条就压在那一行上。 */
export const subtitleStyle = style({
  boxSizing: "border-box",
  width: "100%",
  maxWidth: "calc(960px + 2 * clamp(24px, 4vw, 48px))",
  margin: "0 auto",
  padding: "var(--zui-space-2) clamp(24px, 4vw, 48px) 0",
  "@media": {
    "(max-width: 767px)": {
      paddingInline: "var(--zui-space-5)",
    },
  },
});

/** 附属行的「撑满」档（`width="full"`）：与 `contentFullStyle` 同一套左右内距（20，窄屏 16）。 */
export const subtitleFullStyle = style({
  maxWidth: "none",
  margin: 0,
  padding: "var(--zui-space-2) var(--zui-space-5) 0",
  "@media": {
    "(max-width: 767px)": {
      paddingInline: "var(--zui-space-4)",
    },
  },
});

/** 内容列的「不滚撑满」档（`scroll="none"`）：吃掉滚动层剩下的高度、不自滚（正文里那一层自己滚）。 */
export const contentFillStyle = style({
  display: "flex",
  flexDirection: "column",
  flex: "1 1 auto",
  minHeight: 0,
  overflow: "hidden",
});

/** 说明文案：内容列顶部，与下面第一块留 24px。 */
export const descriptionStyle = style({
  margin: "0 0 var(--zui-space-6)",
  fontSize: "var(--zui-typography-font-size-md)",
  lineHeight: "var(--zui-typography-line-height-lg)",
  color: "var(--zui-color-semantic-content-tertiary)",
});

/** 两栏工作区：左列 228px（上游 212px + 6px 行内距 + 10px 起始内距）+ 右列内容。 */
export const workspaceStyle = style({
  display: "grid",
  flex: "1 1 auto",
  gridTemplateColumns: "228px minmax(0, 1fr)",
  minWidth: 0,
  minHeight: 0,
});

/** 左列导航：自己滚，右缘一根细线。 */
export const navStyle = style({
  boxSizing: "border-box",
  minWidth: 0,
  minHeight: 0,
  overflowY: "auto",
  scrollbarGutter: "stable",
  borderInlineEnd: "0.5px solid var(--zui-color-semantic-border-strong)",
});

/** 右列：滚动层装内容列。 */
export const paneStyle = style({
  display: "flex",
  flexDirection: "column",
  minWidth: 0,
  minHeight: 0,
  overflow: "hidden",
});

/** 状态态：整屏居中（读取中 / 读失败这类没有正文可看的）。 */
export const statusStyle = style({
  display: "flex",
  flex: "1 1 auto",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  gap: "var(--zui-space-3)",
  minWidth: 0,
  minHeight: 0,
  padding: "var(--zui-space-6)",
  textAlign: "center",
});
