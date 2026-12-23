// 布局壳的 store：一帧的测量、面板偏好、呈现上报。**根作用域自己造**（上游 `ui-layout` 的
// store 写口拿不到，重写这一份才有写入口，见 ADR 与设计 9）。
//
// 对齐上游 `ui-layout/src/client/stores.ts`：持久化键、值形状、夹取与各动作语义都一样；
// 上游升版时逐条对照这一份。
import type {
  EngineStoreHandle,
  ObservableSnapshot,
  SnapshotStore,
} from "@deepseek-ai/dsh-client-store";
import type { MainPanelId } from "@deepseek-ai/dsh-client-ui-layout/client";
import { defineStore } from "@deepseek-ai/dsh-client-store";
import {
  RIGHTBAR_DEFAULT_RATIO,
  RIGHTBAR_MAX_RATIO,
  RIGHTBAR_MIN,
  SIDEBAR_AUTO_COLLAPSE,
  SIDEBAR_DEFAULT,
  SIDEBAR_DRAWER_BREAKPOINT,
  SIDEBAR_MAX,
  SIDEBAR_MIN,
  clampWidth,
} from "./columns.ts";

/** 左右栏宽度的 localStorage 键（沿用上游同一个键，不另立第二套）。 */
export const LAYOUT_WIDTHS_STORAGE_KEY = "dsh.layout.widths";

/**
 * 一帧的布局状态。
 *
 * 只有左栏与右栏的宽度跨刷新保留；响应式让步从不改写宽度，右栏的展开状态归它的占用者。
 */
export interface LayoutState {
  /** 主面板选中项（`null` 显示当前会话；全局面板保持当前会话不变）。 */
  panelInfo: PanelInfoState;
  /** 这一帧的几何与呈现上报。 */
  layoutInfo: LayoutInfo;
}

/** `main` 面板的选中项。 */
export interface PanelInfoState {
  /** 选中的全局面板；`null` 显示当前会话。 */
  activePanelId: MainPanelId | null;
}

/** 这一帧的几何与呈现上报（`data-` 属性与三列轨道的输入）。 */
export interface LayoutInfo {
  /** 左栏宽偏好（0 = 收起）。 */
  sidebar: number;
  /** 最近一次正的帧宽测量；首帧用窗口宽引导。 */
  viewportWidth: number;
  /** 窄屏下手动展开的临时覆盖。 */
  narrowExpanded: boolean;
  /** 右栏的宽度偏好（首次打开前是 `null`）。 */
  rightbar: number | null;
  /** 右栏是否画出来（任一呈现）。 */
  rightbarShown: boolean;
  /** 右栏是否占一条轨道（含全屏盖在其上的情形）。 */
  rightbarTrack: boolean;
  /** 右栏是否全屏呈现（全屏时藏掉外侧拖拽手柄）。 */
  rightbarFullscreen: boolean;
  /** 全屏退出到下一次几何动作之间不要过渡动画。 */
  rightbarInstant: boolean;
}

/** 跨刷新保留的宽度偏好。 */
export type LayoutWidths = Pick<LayoutInfo, "sidebar" | "rightbar">;

/**
 * store 的动作集（`defineStore` 的 draft 直写；组件拿到的 `actions` 是剥掉 draft 的绑定版）。
 *
 * 写成 type 字面量而不是 interface：`ActionsDecl<T>` 是 `Record<string, fn>`，interface 没有隐式索引签名。
 */
export type LayoutActions = {
  /** 选中一个全局面板（或 `null` 回到当前会话）。 */
  selectPanel: (draft: LayoutState, panelId: MainPanelId | null) => void;
  /** 按当前注册的 `main` 键丢掉已不存在的选中项。 */
  retainMainPanels: (draft: LayoutState, panelIds: readonly string[]) => void;
  /** 写左栏宽（夹进拖拽区间）。 */
  setSidebar: (draft: LayoutState, px: number) => void;
  /** 切换左栏（窄屏改临时展开，宽屏在收起与缺省宽之间切）。 */
  toggleSidebar: (draft: LayoutState) => void;
  /** 写帧宽（跨断点时丢掉窄屏覆盖）。 */
  setViewportWidth: (draft: LayoutState, width: number) => void;
  /** 写右栏宽（夹进拖拽区间，上限按当前帧宽算）。 */
  setRightbar: (draft: LayoutState, px: number) => void;
  /** 上报右栏的呈现（轨道与全屏）。 */
  openRightbar: (draft: LayoutState, track: boolean, fullscreen: boolean) => void;
  /** 上报右栏隐藏（没有轨道、没有手柄）。 */
  closeRightbar: (draft: LayoutState) => void;
};

/**
 * 读一个未经校验的保存值里的数字成员。
 * @param saved - 保存值（没校验过）。
 * @param key - 要读的成员。
 * @returns 有限的数字，或 `undefined`。
 */
function savedWidth(saved: unknown, key: keyof LayoutWidths): number | undefined {
  if (typeof saved !== "object" || saved === null) return undefined;
  const width: unknown = Reflect.get(saved, key);
  return typeof width === "number" && Number.isFinite(width) ? width : undefined;
}

/**
 * 把保存的宽度收进各自的拖拽区间（缺或非法就取缺省；存下的「已收起」左栏 0 恢复成缺省宽）。
 * @param saved - 之前写下的宽度（没校验过）。
 * @returns 恢复出的宽度偏好。
 */
function restoreWidths(saved: unknown): LayoutWidths {
  const sidebar = savedWidth(saved, "sidebar");
  const rightbar = savedWidth(saved, "rightbar");
  return {
    sidebar:
      sidebar === undefined || sidebar <= 0
        ? SIDEBAR_DEFAULT
        : clampWidth(sidebar, SIDEBAR_MIN, SIDEBAR_MAX),
    rightbar: rightbar === undefined ? null : Math.max(RIGHTBAR_MIN, Math.round(rightbar)),
  };
}

/**
 * 造布局面板的 store 句柄。
 *
 * 左栏的偏好就是它的宽度，所以收起即忘掉拖拽宽、再展开回到契约缺省；右栏首次打开占帧宽的 45%，
 * 之后跨改宽与收保留那个 px 偏好。拖拽写入按当前帧的区间夹取；窄屏下的左栏切换只改临时展开，
 * 打开右栏会清掉那个覆盖。
 * @param saved - 之前写下的宽度（没校验过）；不给就从缺省开始。
 * @returns store 句柄（声明、类型、身份与工厂合一）。
 */
export function createLayoutStore(saved?: unknown): EngineStoreHandle<LayoutState, LayoutActions> {
  const widths = restoreWidths(saved);
  return defineStore({
    init: (): LayoutState => ({
      panelInfo: { activePanelId: null },
      layoutInfo: {
        sidebar: widths.sidebar,
        viewportWidth: window.innerWidth,
        narrowExpanded: false,
        rightbar: widths.rightbar,
        rightbarShown: false,
        rightbarTrack: false,
        rightbarFullscreen: false,
        rightbarInstant: false,
      },
    }),
    actions: {
      selectPanel: (d, panelId: MainPanelId | null) => {
        d.panelInfo.activePanelId = panelId;
        if (d.layoutInfo.viewportWidth < SIDEBAR_DRAWER_BREAKPOINT)
          d.layoutInfo.narrowExpanded = false;
      },
      retainMainPanels: (d, panelIds: readonly string[]) => {
        const active = d.panelInfo.activePanelId;
        if (active !== null && !panelIds.includes(active)) d.panelInfo.activePanelId = null;
      },
      setSidebar: (d, px: number) => {
        d.layoutInfo.rightbarInstant = false;
        d.layoutInfo.sidebar = clampWidth(px, SIDEBAR_MIN, SIDEBAR_MAX);
      },
      // 窄屏只翻临时展开：宽度偏好原样留着，重新拉宽就回到被压之前的布局。
      toggleSidebar: (d) => {
        d.layoutInfo.rightbarInstant = false;
        if (d.layoutInfo.viewportWidth < SIDEBAR_AUTO_COLLAPSE) {
          d.layoutInfo.narrowExpanded = !d.layoutInfo.narrowExpanded;
        } else {
          d.layoutInfo.sidebar = d.layoutInfo.sidebar === 0 ? SIDEBAR_DEFAULT : 0;
        }
      },
      // 跨断点（任一方向）都丢掉临时覆盖：窄屏默认自动收起，宽屏状态就是偏好。
      setViewportWidth: (d, width: number) => {
        if (d.layoutInfo.viewportWidth === width) return;
        d.layoutInfo.rightbarInstant = false;
        if (
          d.layoutInfo.viewportWidth < SIDEBAR_AUTO_COLLAPSE !== width < SIDEBAR_AUTO_COLLAPSE ||
          d.layoutInfo.viewportWidth < SIDEBAR_DRAWER_BREAKPOINT !==
            width < SIDEBAR_DRAWER_BREAKPOINT
        ) {
          d.layoutInfo.narrowExpanded = false;
        }
        d.layoutInfo.viewportWidth = width;
      },
      setRightbar: (d, px: number) => {
        d.layoutInfo.rightbarInstant = false;
        d.layoutInfo.rightbar = clampWidth(
          px,
          RIGHTBAR_MIN,
          Math.max(RIGHTBAR_MIN, d.layoutInfo.viewportWidth * RIGHTBAR_MAX_RATIO),
        );
      },
      openRightbar: (d, track: boolean, fullscreen: boolean) => {
        if (
          !d.layoutInfo.rightbarShown ||
          d.layoutInfo.rightbarTrack !== track ||
          d.layoutInfo.rightbarFullscreen !== fullscreen
        ) {
          d.layoutInfo.rightbarInstant = d.layoutInfo.rightbarFullscreen && !fullscreen;
        }
        if (!d.layoutInfo.rightbarShown && d.layoutInfo.viewportWidth < SIDEBAR_AUTO_COLLAPSE) {
          d.layoutInfo.narrowExpanded = false;
        }
        d.layoutInfo.rightbar ??= Math.max(
          RIGHTBAR_MIN,
          Math.round(d.layoutInfo.viewportWidth * RIGHTBAR_DEFAULT_RATIO),
        );
        d.layoutInfo.rightbarShown = true;
        d.layoutInfo.rightbarTrack = track;
        d.layoutInfo.rightbarFullscreen = fullscreen;
      },
      closeRightbar: (d) => {
        if (d.layoutInfo.rightbarShown)
          d.layoutInfo.rightbarInstant = d.layoutInfo.rightbarFullscreen;
        d.layoutInfo.rightbarShown = false;
        d.layoutInfo.rightbarTrack = false;
        d.layoutInfo.rightbarFullscreen = false;
      },
    },
  });
}

/** 布局 store 的句柄类型（组件 props 的 `PropsStore` 靠它推 `useStore` / `actions`）。 */
export type LayoutStoreHandle = ReturnType<typeof createLayoutStore>;

/**
 * 一份 store 实例的左栏与右栏宽变了就写回（含拖拽的每一帧）。
 *
 * 右栏首次打开的缺省（帧宽的 45%）不写回：下次刷新按当时的帧宽再算，只有它之后真的被改过才存。
 * @param instance - 活着的 store 实例。
 * @param target - 持久化目标（收 `{ sidebar, rightbar }`）。
 * @returns 停止写回的撤销函数。
 */
export function saveLayoutWidths(
  instance: ObservableSnapshot<LayoutState>,
  target: SnapshotStore<unknown>,
): () => void {
  const initial = instance.getSnapshot().layoutInfo;
  // 这次改动之前的右栏内存宽；首次打开之前是 null。
  let rightbar = initial.rightbar;
  let saved: LayoutWidths = { sidebar: initial.sidebar, rightbar: initial.rightbar };
  return instance.subscribe(() => {
    const next = instance.getSnapshot().layoutInfo;
    // 把 null 填成首次打开的缺省不是一次改宽。
    const resized = rightbar !== null && next.rightbar !== rightbar;
    const widths = { sidebar: next.sidebar, rightbar: resized ? next.rightbar : saved.rightbar };
    rightbar = next.rightbar;
    if (widths.sidebar === saved.sidebar && widths.rightbar === saved.rightbar) return;
    saved = widths;
    target.set(saved);
  });
}
