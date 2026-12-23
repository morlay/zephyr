// 布局壳的列宽几何：右栏先缩、再失轨道，最后才让中栏跌破最小宽度。侧栏不在这里让步
// （有效偏好由 `Frame` 在响应式折叠之后给）。
//
// 对齐上游 `ui-layout/src/client/columns.ts` 的常量与算法：上游升版时逐条对照这一份。

/** 一帧里解出来的三列宽度（px）。 */
export interface Columns {
  /** 左栏轨道宽。 */
  readonly sidebar: number;
  /** 中栏剩余宽。 */
  readonly center: number;
  /** 右栏轨道宽（0 = 没有轨道）。 */
  readonly rightbar: number;
}

/** 右栏正常打开时保护的中栏最小宽。 */
export const CENTER_MIN = 400;

/** 左栏拖拽下限。 */
export const SIDEBAR_MIN = 264;

/** 左栏拖拽上限。 */
export const SIDEBAR_MAX = 420;

/** 用户拖过之前的左栏宽。 */
export const SIDEBAR_DEFAULT = 280;

/** 折叠后的左栏轨道：24px 图标列 + 两侧各 16px 内距。 */
export const SIDEBAR_COLLAPSED = 56;

/** 低于这个宽度，左栏改成盖在中栏上的抽屉（不保留轨道）。 */
export const SIDEBAR_DRAWER_BREAKPOINT = 768;

/** 低于这个宽度，左栏自动折成轨道；在这个宽度以下手动切换只改「临时展开」。 */
export const SIDEBAR_AUTO_COLLAPSE = 1024;

/** 右栏拖拽下限。 */
export const RIGHTBAR_MIN = 300;

/** 右栏正常宽占一帧的上限比例。 */
export const RIGHTBAR_MAX_RATIO = 0.7;

/** 右栏首次打开时占一帧的比例。 */
export const RIGHTBAR_DEFAULT_RATIO = 0.45;

/**
 * 把宽度收进它的契约区间（四舍五入）。
 * @param px - 请求的宽度。
 * @param min - 区间下界。
 * @param max - 区间上界。
 * @returns 收进区间后的宽度。
 */
export function clampWidth(px: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(px)));
}

/**
 * 解一帧的三列宽度。
 * @param viewport - 可用帧宽（px）。
 * @param sidebar - 左栏宽偏好（0 = 收起）。
 * @param rightbar - 右栏要的宽（0 = 不要轨道）。
 * @param collapsedWidth - 收起的左栏的轨道宽（缺省保留图标轨；0 = 整列隐藏）。
 * @param centeredSidebar - 展开的左栏把它的边放到帧中点。
 * @returns 缩或退掉右栏之后的实际宽度；只有在没有右栏轨道时中栏才会跌破下限。
 */
export function computeColumns(
  viewport: number,
  sidebar: number,
  rightbar: number,
  collapsedWidth = SIDEBAR_COLLAPSED,
  centeredSidebar = false,
): Columns {
  const s =
    sidebar === 0
      ? collapsedWidth
      : centeredSidebar
        ? viewport / 2
        : clampWidth(sidebar, SIDEBAR_MIN, SIDEBAR_MAX);
  const available = viewport - s - CENTER_MIN;
  const r =
    rightbar === 0 || available < RIGHTBAR_MIN
      ? 0
      : Math.min(available, clampWidth(rightbar, RIGHTBAR_MIN, viewport * RIGHTBAR_MAX_RATIO));
  return { sidebar: s, center: Math.max(0, viewport - s - r), rightbar: r };
}
