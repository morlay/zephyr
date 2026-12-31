/* oxlint-disable react/refs, react/hooks, react/memo-dependencies -- 布局壳照上游 `ui-layout` 的 `AppFrame` 写：
   渲染期写拖拽基点 / 帧宽的 ref、从框架注入的 props 取 selector hook、useMemo 的依赖表都保持上游形态
   （上游升版时逐条对照这一份）。 */
// 三列的布局壳：占 `root` 位置（web 壳只渲染 `root`）。它拥有栅格轨道（左栏 | 中栏 | 右栏）、
// 拖拽手柄（指针捕获 + rAF 节流）、三列的求解（`columns.ts`）与子位置的渲染决定：左栏位置收到这一帧
// 解出来的实时参数。root 作用域的 `main` 位置选当前会话或一个全局面板。每一列的占用者自己拥有会话绑定，
// 并上报它要的几何。
//
// 右栏是轨道、不是盒子：占用者把面板贴在帧的右边缘（右栏正常宽处），轨道只决定中栏是否让位。占用者经
// `ctx.layout` 上报 shown / track / fullscreen；全屏保留上报的轨道但藏掉外侧手柄。
//
// 对齐上游 `ui-layout/src/client/AppFrame.tsx` 的 DOM 结构、`data-` 属性与 class 键名（上游升版时逐条对照）；
// 数据只经框架给的那几份 shares 进来（没有自造 hook，也不 import 任何上游包）。
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import type {
  HostObservable,
  InjectFace,
  PropsLocale,
  PropsRenderSlots,
  PropsRuntime,
  PropsStore,
} from "@deepseek-ai/dsh-client-ui-slots/client";
import {
  CENTER_MIN,
  RIGHTBAR_DEFAULT_RATIO,
  RIGHTBAR_MAX_RATIO,
  RIGHTBAR_MIN,
  SIDEBAR_AUTO_COLLAPSE,
  SIDEBAR_COLLAPSED,
  SIDEBAR_DEFAULT,
  SIDEBAR_DRAWER_BREAKPOINT,
  clampWidth,
  computeColumns,
} from "./columns.ts";
import { DocumentTitle } from "./DocumentTitle.tsx";
import type { LayoutStoreHandle } from "./stores.ts";
import {
  bottomRowStyle,
  centerColStyle,
  drawerMaskStyle,
  frameStyle,
  handleStyle,
  leadingSeatStyle,
  mainPanelStyle,
  overlayLayerStyle,
  rightbarColStyle,
  sidebarColStyle,
} from "./Frame.css.ts";

/** root 注册给壳的注入面：折叠姿态与左栏是否有占用者。 */
export interface LayoutFrameInjected {
  readonly hooks: {
    /** 折叠屏横屏（`device-posture`）。 */
    readonly foldedLandscape: HostObservable<boolean>;
    /** `sidebar` 位置有没有占用者：没人占就不留左栏轨道。 */
    readonly sidebarOccupied: HostObservable<boolean>;
  };
}

/** 壳收到的全部 props：root 的运行时 share、六个子位置、布局 store、字典与注入的注入面。 */
export type LayoutFrameProps = PropsRuntime<"root"> &
  PropsRenderSlots<
    "sidebar" | "main" | "rightbar" | "shell.bottom" | "shell.overlay" | "shell.leading"
  > &
  PropsStore<LayoutStoreHandle> &
  PropsLocale<"common"> &
  InjectFace<LayoutFrameInjected>;

/**
 * 不响应交互的属性（React 18 只把 `inert` 当字符串转发，React 19 把空串当 false。
 * 写 `object` 是因为 React 18 的 DOM 类型里没有 `inert`，React 19 的又把它声明成 boolean）。
 * @param inert - 是否让这棵子树不响应交互。
 * @returns 要摊到元素上的属性。
 */
function inertProps(inert: boolean): object {
  return inert ? { inert: "inert" } : {};
}

/**
 * 中栏的栅格项。
 * @param props - 子内容与 inert 标记。
 * @returns 渲染结果。
 */
function CenterColumn(props: { children?: ReactNode; inert: boolean }): ReactNode {
  return (
    <div className={centerColStyle} {...inertProps(props.inert)}>
      {props.children}
    </div>
  );
}

/**
 * 订阅 `main` 的键（不让整帧跟着每个面板 id 变）。
 * @param props - `usePanelInfo` 与 `main` 的渲染面。
 * @returns 渲染结果。
 */
function MainPanel({
  usePanelInfo,
  renderSlot,
}: Pick<PropsRuntime<"root">, "usePanelInfo"> & PropsRenderSlots<"main">): ReactNode {
  const panelId = usePanelInfo((info) => info.activePanelId);
  return (
    <div className={mainPanelStyle} data-global-panel={panelId !== null || undefined}>
      {renderSlot("main", {}, { entryKey: panelId ?? "conversation" })}
    </div>
  );
}

/**
 * 右栏的栅格项：没有轨道时宽度为 0；占用者的面板贴在这一列的右边缘上（那条边永远不动），
 * 所以没有轨道时它可以盖到中栏上。
 * @param props - 子内容与 inert 标记。
 * @returns 渲染结果。
 */
function RightbarColumn(props: { children?: ReactNode; inert: boolean }): ReactNode {
  return (
    <div className={rightbarColStyle} data-rightbar-col {...inertProps(props.inert)}>
      {props.children}
    </div>
  );
}

/** 一个拖拽手柄的 props。 */
interface DragHandleProps {
  /** 哪一列的手柄（悬停显形的 CSS 按它选列）。 */
  readonly side: "sidebar" | "rightbar";
  /** 手柄的横向位置（px，列边界上）。 */
  readonly left: number;
  /** 按下：记拖拽基点。 */
  readonly onStart: () => void;
  /** 拖动：相对按下点的位移。 */
  readonly onDrag: (dx: number) => void;
  /** 松手 / 取消。 */
  readonly onEnd: () => void;
}

/**
 * 一个拖拽手柄：指针捕获、按 rAF 节流上报相对按下点的位移。按下去没离开原点就不上报，
 * 于是不会把宽度偏好换成渲染出来的拖拽基点。
 * @param props - 那一列的手柄与三个回调。
 * @returns 渲染结果。
 */
function DragHandle(props: DragHandleProps): ReactNode {
  const [dragging, setDragging] = useState(false);
  const origin = useRef(0);
  const latest = useRef(0);
  const moved = useRef(false);
  const frame = useRef<number | null>(null);
  const capture = useRef<{ element: HTMLDivElement; id: number } | null>(null);
  const callbacks = useRef({ onStart: props.onStart, onDrag: props.onDrag, onEnd: props.onEnd });
  callbacks.current = { onStart: props.onStart, onDrag: props.onDrag, onEnd: props.onEnd };

  const endDrag = useCallback(() => {
    const active = capture.current;
    if (active === null) return;
    capture.current = null;
    if (frame.current !== null) {
      cancelAnimationFrame(frame.current);
      frame.current = null;
    }
    if (active.element.hasPointerCapture(active.id))
      active.element.releasePointerCapture(active.id);
    setDragging(false);
    callbacks.current.onEnd();
  }, []);
  useEffect(() => endDrag, [endDrag]);

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || capture.current !== null) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    capture.current = { element: e.currentTarget, id: e.pointerId };
    origin.current = e.clientX;
    latest.current = e.clientX;
    moved.current = false;
    callbacks.current.onStart();
    setDragging(true);
  }, []);
  const onPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (capture.current?.id !== e.pointerId) return;
    latest.current = e.clientX;
    if (e.clientX !== origin.current) moved.current = true;
    if (!moved.current) return;
    frame.current ??= requestAnimationFrame(() => {
      frame.current = null;
      callbacks.current.onDrag(latest.current - origin.current);
    });
  }, []);
  const onPointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (capture.current?.id !== e.pointerId) return;
      if (moved.current || e.clientX !== origin.current)
        callbacks.current.onDrag(e.clientX - origin.current);
      endDrag();
    },
    [endDrag],
  );
  const onPointerCancel = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (capture.current?.id === e.pointerId) endDrag();
    },
    [endDrag],
  );

  return (
    <div
      className={handleStyle}
      style={{ left: props.left }}
      data-side={props.side}
      data-dragging={dragging || undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onLostPointerCapture={onPointerCancel}
    />
  );
}

/**
 * 三列的布局壳（见模块说明）。
 * @param props - root 的运行时 share、六个子位置、布局 store、字典与注入面。
 * @returns 渲染结果。
 */
export function LayoutFrame({
  useStore,
  useSessions,
  usePanelInfo,
  useFoldedLandscape,
  useSidebarOccupied,
  actions,
  renderSlot,
  t,
}: LayoutFrameProps): ReactNode {
  const layoutInfo = useStore((state) => state.layoutInfo);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const viewport = layoutInfo.viewportWidth;
  const foldedLandscape = useFoldedLandscape((matches) => matches);
  const sidebarOccupied = useSidebarOccupied((occupied) => occupied);

  // 量帧自己的盒子（不是窗口）：按 rAF 节流的 ResizeObserver。
  useLayoutEffect(() => {
    const el = frameRef.current;
    if (el === null) return () => {};
    let raf: number | null = null;
    let disposed = false;
    const measure = () => {
      const width = el.getBoundingClientRect().width;
      if (width > 0) actions.setViewportWidth(width);
    };
    measure();
    const observer = new ResizeObserver(() => {
      if (disposed) return;
      raf ??= requestAnimationFrame(() => {
        raf = null;
        measure();
      });
    });
    observer.observe(el);
    return () => {
      disposed = true;
      observer.disconnect();
      if (raf !== null) cancelAnimationFrame(raf);
    };
  }, [actions]);

  const narrow = viewport < SIDEBAR_AUTO_COLLAPSE;
  const windowsTitlebar = document.documentElement.hasAttribute("data-windows-titlebar");
  const drawer = sidebarOccupied && viewport < SIDEBAR_DRAWER_BREAKPOINT && !windowsTitlebar;
  const centeredSidebar = foldedLandscape && viewport >= SIDEBAR_DRAWER_BREAKPOINT;
  const sidebarCollapsed =
    !sidebarOccupied || (narrow ? !layoutInfo.narrowExpanded : layoutInfo.sidebar === 0);
  const drawerOpen = drawer && !sidebarCollapsed;
  // 从收起的轨道进入抽屉模式时，背板立刻藏起来。
  const [sidebarTransition, setSidebarTransition] = useState({
    drawer,
    collapsed: sidebarCollapsed,
    instant: true,
  });
  if (sidebarTransition.drawer !== drawer || sidebarTransition.collapsed !== sidebarCollapsed) {
    setSidebarTransition({
      drawer,
      collapsed: sidebarCollapsed,
      instant: drawer && sidebarCollapsed && sidebarTransition.collapsed,
    });
  }
  const sidebarPreference = sidebarCollapsed
    ? 0
    : layoutInfo.sidebar === 0
      ? SIDEBAR_DEFAULT
      : layoutInfo.sidebar;
  const rightbarPreference = layoutInfo.rightbar ?? viewport * RIGHTBAR_DEFAULT_RATIO;
  // 桌面端重开控件占着 `shell.leading`（macOS）或 Windows 标题行；两个平台都不保留图标轨。
  const darwin = document.documentElement.dataset.platform === "darwin";
  const collapsedWidth =
    !sidebarOccupied || drawer || darwin || windowsTitlebar ? 0 : SIDEBAR_COLLAPSED;
  // 窄帧上打开右栏会把左栏收起：可容纳性判定要在占用者的第一份 shown 上报到达之前就含上那份空间。
  const normal = computeColumns(
    viewport,
    !layoutInfo.rightbarShown && narrow ? 0 : sidebarPreference,
    rightbarPreference,
    collapsedWidth,
    centeredSidebar,
  );
  const cols = computeColumns(
    viewport,
    drawer ? 0 : sidebarPreference,
    layoutInfo.rightbarTrack ? rightbarPreference : 0,
    collapsedWidth,
    centeredSidebar,
  );
  const colsRef = useRef(cols);
  colsRef.current = cols;
  const rightbarWidth = useRef(normal.rightbar);
  rightbarWidth.current = normal.rightbar;

  // 拖拽基点是按下那一刻渲染出来的宽度（抓一个被让步夹过的面板不能跳回存着的偏好）；
  // 整个手势里它冻住，位移才不会叠加。
  const sidebarBase = useRef(0);
  const rightbarBase = useRef(0);
  // 整个手势期间轨道的过渡都停：缓动的轨道会让列的边脱离指针（Frame.css.ts）。
  const [dragging, setDragging] = useState(false);
  // 轨道缓动只给离散的开合与折叠变化：`data-animating` 在左栏呈现或右栏轨道翻转时挂上，过渡结束
  // （或 600ms 兜底）时摘下。稳态的帧宽变化不缓动（Frame.css.ts），跟着帧宽一起来的切换也不缓动
  // ——那是响应式自动收起在窗口缩放中间触发，缓动会追着活的窗口边跑。重复切换会重开结算窗口。
  const [animating, setAnimating] = useState(0);
  const trackToggle = `${sidebarCollapsed}:${layoutInfo.rightbarTrack}:${centeredSidebar}`;
  const previousToggle = useRef(trackToggle);
  const previousViewport = useRef(viewport);
  // 在子组件的 layout effect 量新列宽之前先把过渡挂上。
  const animateTracks =
    previousViewport.current === viewport &&
    (animating > 0 || previousToggle.current !== trackToggle);
  useLayoutEffect(() => {
    const viewportChanged = previousViewport.current !== viewport;
    previousViewport.current = viewport;
    if (viewportChanged) {
      previousToggle.current = trackToggle;
      setAnimating(0);
      return;
    }
    if (previousToggle.current === trackToggle) return;
    previousToggle.current = trackToggle;
    setAnimating((token) => token + 1);
  }, [trackToggle, viewport]);
  useEffect(() => {
    if (animating === 0) return () => {};
    const frame = frameRef.current;
    if (frame === null) return () => {};
    const settle = () => {
      setAnimating(0);
    };
    const onTransitionEnd = (event: TransitionEvent) => {
      if (event.target === frame && event.propertyName === "grid-template-columns") settle();
    };
    frame.addEventListener("transitionend", onTransitionEnd);
    const timer = setTimeout(settle, 600);
    return () => {
      frame.removeEventListener("transitionend", onTransitionEnd);
      clearTimeout(timer);
    };
  }, [animating]);
  const onDragEnd = useCallback(() => {
    setDragging(false);
  }, []);
  const onSidebarStart = useCallback(() => {
    sidebarBase.current = colsRef.current.sidebar;
    setDragging(true);
  }, []);
  const onSidebarDrag = useCallback(
    (dx: number) => {
      actions.setSidebar(sidebarBase.current + dx);
    },
    [actions],
  );
  const onRightbarStart = useCallback(() => {
    rightbarBase.current = rightbarWidth.current;
    setDragging(true);
  }, []);
  const onRightbarDrag = useCallback(
    (dx: number) => {
      actions.setRightbar(rightbarBase.current - dx);
    },
    [actions],
  );
  const productTitle = t("brand.localBuild");
  // 渲染出来的模板让栅格自己解让步：中栏声明它保护的下限、右栏要它被夹过的偏好，于是窗口缩放与帧边
  // 落在同一次布局里。JS 那份求解落后视口一个 ResizeObserver + rAF 帧；由它来算让步时中栏整口吞下
  // 每次变化、两帧之后才被纠正——能看见抖动。`cols` 只留离散的决定（有没有轨道、收起状态）与拖拽基点。
  const rightbarMax =
    cols.rightbar === 0
      ? 0
      : clampWidth(rightbarPreference, RIGHTBAR_MIN, viewport * RIGHTBAR_MAX_RATIO);
  const sidebarWidth = drawer
    ? Math.min(layoutInfo.sidebar || SIDEBAR_DEFAULT, Math.max(0, viewport - 48))
    : cols.sidebar;
  const sidebarAnimating = animateTracks && !dragging;
  const sidebar = useMemo(
    () =>
      renderSlot("sidebar", {
        collapsed: sidebarCollapsed,
        width: sidebarWidth,
        drawer,
        animating: sidebarAnimating,
      }),
    [renderSlot, sidebarCollapsed, sidebarWidth, drawer, sidebarAnimating],
  );
  const main = useMemo(
    () => <MainPanel usePanelInfo={usePanelInfo} renderSlot={renderSlot} />,
    [usePanelInfo, renderSlot],
  );
  const overlays = useMemo(() => renderSlot("shell.overlay", {}), [renderSlot]);
  // 前置座位服务抽屉与完全隐藏的 macOS 左栏（Windows 原生标题行自己带控件）。
  const leading = useMemo(() => renderSlot("shell.leading", {}), [renderSlot]);
  const leadingMounted = drawer || (darwin && sidebarCollapsed);

  return (
    <div
      ref={frameRef}
      className={frameStyle}
      style={{
        ...(windowsTitlebar ? { "--dsh-windows-sidebar-width": `${cols.sidebar}px` } : {}),
        gridTemplateColumns: `${cols.sidebar}px minmax(${
          cols.rightbar === 0 ? 0 : CENTER_MIN
        }px, 1fr) minmax(0px, ${rightbarMax}px)`,
      }}
      data-sidebar-collapsed={sidebarCollapsed || undefined}
      data-sidebar-drawer={drawer || undefined}
      data-sidebar-instant={(drawer && sidebarCollapsed && sidebarTransition.instant) || undefined}
      data-rightbar-collapsed={cols.rightbar === 0 || undefined}
      data-rightbar-fullscreen={layoutInfo.rightbarFullscreen || undefined}
      data-rightbar-instant={layoutInfo.rightbarInstant || undefined}
      data-dragging={dragging || undefined}
      data-animating={animateTracks || undefined}
    >
      <DocumentTitle
        productTitle={productTitle}
        useSessions={useSessions}
        usePanelInfo={usePanelInfo}
      />
      {drawer && (
        <div
          className={drawerMaskStyle}
          data-sidebar-mask
          aria-hidden="true"
          onClick={
            drawerOpen
              ? () => {
                  actions.toggleSidebar();
                }
              : undefined
          }
        />
      )}
      <div
        className={sidebarColStyle}
        style={drawer ? { width: sidebarWidth } : undefined}
        {...inertProps(drawer && sidebarCollapsed)}
      >
        {sidebar}
      </div>
      <>
        <CenterColumn inert={drawerOpen}>{main}</CenterColumn>
        <RightbarColumn inert={drawerOpen}>
          {renderSlot("rightbar", {
            width: normal.rightbar,
            viewportWidth: viewport,
            canShow: normal.rightbar > 0,
          })}
        </RightbarColumn>
      </>
      <div className={bottomRowStyle} data-shell-bottom {...inertProps(drawerOpen)}>
        {renderSlot("shell.bottom", {})}
      </div>
      <div className={overlayLayerStyle} data-shell-overlay>
        {overlays}
      </div>
      {leadingMounted && (
        <div className={leadingSeatStyle} data-shell-leading {...inertProps(drawerOpen)}>
          {leading}
        </div>
      )}
      {/* 收起的图标轨是定宽的：收起时没有拖拽手柄。 */}
      {!drawer && !centeredSidebar && !sidebarCollapsed && (
        <DragHandle
          side="sidebar"
          left={cols.sidebar}
          onStart={onSidebarStart}
          onDrag={onSidebarDrag}
          onEnd={onDragEnd}
        />
      )}
      {layoutInfo.rightbarShown && !layoutInfo.rightbarFullscreen && normal.rightbar > 0 && (
        <DragHandle
          side="rightbar"
          left={viewport - normal.rightbar}
          onStart={onRightbarStart}
          onDrag={onRightbarDrag}
          onEnd={onDragEnd}
        />
      )}
    </div>
  );
}
