// 本文件是上游 `ui-layout/src/client/AppFrame.module.css` 的对齐副本：DOM 结构与几何照它，
// 栅格 / 抽屉 / 手柄的几何不改（上游升版时逐条对照这一份）；token 换 our semantic，平台 / 侧栏姿态的
// 祖先选择器用 `globalStyle` 锚类名。
//
// 与上游的差异（按 BATCH_RULES）：
//   · 侧栏底 `--dsw-specific-sidebar-fill` 落 `background.subtle`；darwin 的 vibrancy 叠层（多层渐变 +
//     `--dsh-sidebar-fullscreen-fill` 与它的 `@property` 注册）不搬 —— our 主题没有 vibrancy token，
//     侧栏底色两平台同一档；
//   · 遮罩的模糊 `--dsw-mask-blur` 不搬（`backdropFilter` 只有 `surface.css.ts` 一份），遮罩只铺
//     `background.overlay`；
//   · 过渡时长 / 缓动换 our 的 `--zui-motion-duration-*` / `--zui-motion-ease-standard`
//     （上游 `--ds-transition-duration-slow` 0.3s → `duration-slow`、`--ds-transition-duration` 0.2s →
//     `duration-normal`、`--ds-ease-in-out` → `ease-standard`）；
//   · 跨文件契约变量照旧声明（`--dsh-frame-top-clearance` / `--dsh-frame-chrome-top` /
//     `--dsh-frame-overlay-top` / `--dsh-windows-content-radius`）：上游业务包（ConversationRoot 等）
//     与本地补丁按它们摆页头的让位，「业务语义变量不搬」不适用于它们；
//   · 内部层叠（11 / 15 / 20 / 70 / 71）是 frame 自己的相对层序，不是 `zIndex` 档位，按字面量写。
import { globalStyle, style } from "@vanilla-extract/css";

/** 三列栅格外壳（相对定位锚拖拽手柄；`data-animating` 才缓动轨道）。 */
export const frameStyle = style({
  position: "relative", // anchors the drag handles, which straddle column borders
  display: "grid",
  gridTemplateRows: "minmax(0, 1fr) auto",
  height: "100%",
  boxSizing: "border-box",
  overflow: "hidden",
  background: "var(--zui-color-semantic-background-base)",
  selectors: {
    // 只有离散的开合 / 折叠才缓动轨道：稳态的帧宽变化（跟着窗口缩放）必须瞬时落地，
    // 缓动的轨道会追着活的窗口边跑，中栏看着橡皮筋一样弹。
    "&[data-animating]": {
      transition: `grid-template-columns var(--zui-motion-duration-slow) var(--zui-motion-ease-standard)`,
    },
    // Dragging writes widths at pointer cadence; easing them would detach the column from the handle.
    "&[data-dragging]": { transition: "none" },
  },
  "@media": {
    "(prefers-reduced-motion: reduce)": {
      selectors: { "&[data-animating]": { transition: "none" } },
    },
  },
});

/** 左栏：0.5px 右边线、底 `background.subtle`。 */
export const sidebarColStyle = style({
  gridColumn: 1,
  gridRow: 1,
  minWidth: 0,
  overflow: "hidden",
  background: "var(--zui-color-semantic-background-subtle)",
  borderRight: `0.5px solid var(--zui-color-semantic-border-strong)`,
});

/** 中栏：纵向 flex，自己不滚。 */
export const centerColStyle = style({
  gridColumn: 2,
  gridRow: 1,
  minWidth: 0,
  display: "flex",
  flexDirection: "column",
  overflow: "hidden",
});

/** 主面板（`main` 位置）。 */
export const mainPanelStyle = style({
  display: "flex",
  flexDirection: "column",
  flex: 1,
  minWidth: 0,
  minHeight: 0,
});

/** 右栏是轨道、不是盒子：不裁剪（占用者贴帧的右边缘，轨道决定中栏是否让位）。 */
export const rightbarColStyle = style({
  gridColumn: 3,
  gridRow: 1,
  position: "relative",
  minWidth: 0,
  overflow: "visible",
});

/** 前置座位（`shell.leading` 的两个 28px 控件，与对话标题行 / 交通灯同行）。 */
export const leadingSeatStyle = style({
  position: "absolute",
  top: 11,
  left: 88,
  // frame 内部层叠（列内容之上、浮层 20 与全屏右栏 40 之下），不是 zIndex 档位。
  zIndex: 15,
  display: "flex",
  alignItems: "center",
  // `-webkit-app-region` 是 Electron 的拖拽几何声明（不是标准 CSS 属性、csstype 没有它的类型）：
  // 借 `vars` 的 index signature 写，VE 按原样输出成声明（键不被 camelCase 改写）。
  vars: { "-webkit-app-region": "no-drag" },
});

/** 拖拽手柄：8px 命中带，骑在列边界上（inline left 由 TSX 给）。 */
export const handleStyle = style({
  position: "absolute",
  gridArea: "1 / 1 / 2 / -1",
  top: 0,
  bottom: 0,
  width: 8,
  marginLeft: -4,
  cursor: "col-resize",
  // 右栏面板 10、列内容更低：手柄要压在它们之上才抓得住。
  zIndex: 11,
  touchAction: "none",
});

/** 抽屉遮罩：铺在 chrome 顶条之下、侧栏抽屉之下的层（70）。 */
export const drawerMaskStyle = style({
  position: "absolute",
  inset: "var(--dsh-frame-chrome-top, 0px) 0 0",
  zIndex: 70,
  background: "var(--zui-color-semantic-background-overlay)",
  opacity: 0,
  pointerEvents: "none",
  transition: `opacity var(--zui-motion-duration-slow) var(--zui-motion-ease-standard)`,
  "@media": {
    "(prefers-reduced-motion: reduce)": { transition: "none" },
  },
});

/** 底条（`shell.bottom` 位置）：横跨三列。 */
export const bottomRowStyle = style({
  gridColumn: "1 / -1",
  minWidth: 0,
  minHeight: 0,
  overflow: "auto",
  background: "var(--zui-color-semantic-background-base)",
});

/** 浮层座位（`shell.overlay` 位置）：不吃指针，子项自己吃。 */
export const overlayLayerStyle = style({
  position: "absolute",
  inset: 0,
  zIndex: 20,
  pointerEvents: "none",
});

// 座位自己不吃指针，子项（浮层的内容）吃（后代选择器走 globalStyle）。
globalStyle(`.${overlayLayerStyle} > *`, { pointerEvents: "auto" });

// ── Windows 原生标题行（`[data-windows-titlebar]`）：标题行在帧外，帧让出同一条高度 ──────────────

globalStyle(`[data-windows-titlebar] .${frameStyle}`, {
  boxSizing: "border-box",
  paddingTop: "var(--dsh-windows-titlebar-height)",
  background: "var(--zui-color-semantic-background-subtle)",
  vars: { "--dsh-windows-content-radius": "16px" },
});

globalStyle(`[data-windows-titlebar] .${centerColStyle}`, {
  background: "var(--zui-color-semantic-background-base)",
  borderRadius: "var(--dsh-windows-content-radius) 0 0 0",
  cornerShape: "round",
});

globalStyle(`[data-windows-titlebar] .${frameStyle}::before`, {
  content: "",
  position: "absolute",
  inset: "0 0 auto",
  height: "var(--dsh-windows-titlebar-height)",
  background: "var(--zui-color-semantic-background-subtle)",
  // 同上：Windows 标题行那条带子是窗口的拖拽区。
  vars: { "-webkit-app-region": "drag" },
});

globalStyle(`[data-windows-titlebar] .${sidebarColStyle}`, { borderRight: "none" });

// ── macOS 桌面：帧透明让 vibrancy 透出，中栏自己铺底并把分隔线挪到不透明的一侧 ──────────────────

globalStyle(`[data-platform="darwin"] .${frameStyle}`, { background: "transparent" });

globalStyle(
  `[data-platform="darwin"] .${frameStyle}:not([data-sidebar-drawer]) .${sidebarColStyle}`,
  {
    borderRight: "none",
  },
);

globalStyle(`[data-platform="darwin"] .${centerColStyle}`, {
  background: "var(--zui-color-semantic-background-base)",
  borderLeft: `0.5px solid var(--zui-color-semantic-border-strong)`,
});

// 右栏轨道在透明帧上自己铺底：轨道与占用者的位移走同一条曲线，中间露出的 vibrancy 会闪。
globalStyle(`[data-platform="darwin"] .${rightbarColStyle}`, {
  background: "var(--zui-color-semantic-background-base)",
});

// darwin 收起的左栏没有图标轨：中栏直接到窗口边，边线画在空气上。
globalStyle(`[data-platform="darwin"] [data-sidebar-collapsed] .${centerColStyle}`, {
  borderLeft: "none",
});

// 全屏藏掉交通灯（preload 把窗口状态镜像到 html[data-fullscreen]）：座位吃下那条带子。
// 12px 起始与展开侧栏的顶条内距一致，收起时切换按钮不动。
globalStyle(`[data-platform="darwin"][data-fullscreen] .${leadingSeatStyle}`, { left: 12 });

// ── 跨文件契约变量：上游业务包与本地补丁按这些变量摆页头与浮层的让位 ─────────────────────────

// 窗口顶条（交通灯、侧栏开关、`shell.leading` 控件）之下的常量留白：两种侧栏姿态都同一个值。
// 声明在根元素上而不是帧上：挂到 document.body 的浮层也要继承。
globalStyle(`html[data-platform="darwin"]`, {
  vars: { "--dsh-frame-top-clearance": "48px" },
});

// 帧内的 Windows 内容已经由 `.frame` 的 padding 让出标题行。
globalStyle(`html[data-windows-titlebar]`, {
  vars: {
    "--dsh-frame-top-clearance": "var(--dsh-windows-titlebar-height)",
    "--dsh-frame-chrome-top": "var(--dsh-windows-titlebar-height)",
  },
});

globalStyle(`html[data-platform="darwin"]`, {
  vars: { "--dsh-frame-overlay-top": "calc(var(--dsh-frame-top-clearance) + 20px)" },
});

globalStyle(`html[data-windows-titlebar]`, {
  vars: { "--dsh-frame-overlay-top": "calc(var(--dsh-frame-top-clearance) + 20px)" },
});

globalStyle(`html[data-platform="darwin"][data-fullscreen]`, {
  vars: { "--dsh-frame-overlay-top": "20px", "--dsh-frame-chrome-top": "0px" },
});

globalStyle(`html[data-windows-titlebar][data-fullscreen]`, {
  vars: { "--dsh-frame-overlay-top": "20px", "--dsh-frame-chrome-top": "0px" },
});

// ── 手柄与轨道的过渡门（离散开合才缓动，拖动 / 稳态 / 全屏瞬时） ─────────────────────────────

globalStyle(`.${frameStyle}[data-animating] .${handleStyle}`, {
  transition: `left var(--zui-motion-duration-slow) var(--zui-motion-ease-standard)`,
});

globalStyle(`.${frameStyle}[data-dragging] .${handleStyle}`, { transition: "none" });

globalStyle(`.${frameStyle}[data-rightbar-fullscreen]`, { transition: "none" });
globalStyle(`.${frameStyle}[data-rightbar-fullscreen] .${handleStyle}`, { transition: "none" });
globalStyle(`.${frameStyle}[data-rightbar-instant]`, { transition: "none" });
globalStyle(`.${frameStyle}[data-rightbar-instant] .${handleStyle}`, { transition: "none" });

globalStyle(`.${frameStyle}[data-animating] .${handleStyle}`, {
  "@media": { "(prefers-reduced-motion: reduce)": { transition: "none" } },
});

// ── 左栏抽屉（`data-sidebar-drawer`）：绝对定位滑入，收起时整列滑出并隐藏 ─────────────────────

globalStyle(`.${frameStyle}[data-sidebar-drawer]`, { overflow: "clip" });

globalStyle(`.${frameStyle}[data-sidebar-drawer] .${mainPanelStyle}[data-global-panel]`, {
  paddingTop: "max(0px, calc(48px - var(--dsh-frame-top-clearance, 0px)))",
});

// 打开的抽屉保持 `transform: none`：任何别的值（哪怕恒等 translate）都会让这一列成为
// fixed 后代的包含块，它的 overflow clip 于是把固定到抽屉外的内容（页脚动作的浮层）裁掉。
globalStyle(`.${frameStyle}[data-sidebar-drawer] .${sidebarColStyle}`, {
  position: "absolute",
  gridArea: "auto",
  inset: "0 auto 0 0",
  zIndex: 71,
  boxSizing: "border-box",
  borderRight: "none",
  transform: "none",
  visibility: "visible",
  transition: `transform var(--zui-motion-duration-slow) var(--zui-motion-ease-standard)`,
});

globalStyle(`.${frameStyle}[data-sidebar-drawer][data-sidebar-collapsed] .${sidebarColStyle}`, {
  transform: "translateX(-100%)",
  visibility: "hidden",
  transition: `transform var(--zui-motion-duration-slow) var(--zui-motion-ease-standard), visibility 0s linear var(--zui-motion-duration-slow)`,
});

globalStyle(`.${frameStyle}[data-sidebar-drawer][data-sidebar-instant] .${sidebarColStyle}`, {
  transition: "none",
});

globalStyle(
  `.${frameStyle}[data-sidebar-drawer]:not([data-sidebar-collapsed]) .${drawerMaskStyle}`,
  { opacity: 1, pointerEvents: "auto" },
);

globalStyle(`.${frameStyle}[data-sidebar-drawer] .${leadingSeatStyle}`, { top: 11, left: 12 });

globalStyle(`[data-platform="darwin"] .${frameStyle}[data-sidebar-drawer] .${leadingSeatStyle}`, {
  left: 88,
});

globalStyle(
  `[data-platform="darwin"][data-fullscreen] .${frameStyle}[data-sidebar-drawer] .${leadingSeatStyle}`,
  { left: 12 },
);

globalStyle(`.${frameStyle}[data-sidebar-drawer] .${sidebarColStyle}`, {
  "@media": { "(prefers-reduced-motion: reduce)": { transition: "none" } },
});

globalStyle(`.${frameStyle}[data-sidebar-drawer][data-sidebar-collapsed] .${sidebarColStyle}`, {
  "@media": { "(prefers-reduced-motion: reduce)": { transition: "none" } },
});
