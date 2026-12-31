// 可调分栏：一列（或一行）面板，面板之间的把手能拖、能按方向键调。
// 面板尺寸（flex 与 min-width / min-height）、把手的分隔符语义（`role=separator`、`aria-valuenow` /
// `aria-valuemin` / `aria-valuemax`）、方向键 / Enter 收合与 `layout`（百分比数组）都由
// `@ui-sdk/react/resizable` 绑定；`layout` 省略时尺寸由 ui-sdk 自己记着。
// 视觉自写（上游 `ui-primitives` 没有同名件）：6px 把手，中间一条 1px 分隔线（照本包 `Separator` 的
// `--dsw-alias-border-l2`），hover / 拖动 / 键盘高亮时换主色。

import { Fragment, type ReactNode } from "react";
import { Resizable as UiResizable, ResizableHandle, ResizablePanel } from "@ui-sdk/react/resizable";
import { classes } from "../classes.ts";
import { resizableRecipe } from "./Resizable.css.ts";

/** `Resizable` 的一格面板。 */
export interface ResizablePanelData {
  /** 这一格的稳定 id（`layout` 与持久化的键都按它）。 */
  id: string;
  /** 面板内容。 */
  children: ReactNode;
  /** 初始占比（百分比）；省略时平分。 */
  defaultSize?: number | undefined;
  /** 最小占比（百分比）。 */
  minSize?: number | undefined;
  /** 最大占比（百分比）。 */
  maxSize?: number | undefined;
  /** 是否能被拖到 0（收合）。 */
  collapsible?: boolean | undefined;
}

export interface ResizableProps {
  /** 按显示顺序排的面板。 */
  panels: readonly ResizablePanelData[];
  /** 面板排的方向：`horizontal` 是左右分栏（把手竖着），`vertical` 是上下分栏；缺省左右。 */
  orientation?: "horizontal" | "vertical";
  /** 布局变化时回调（百分比数组，顺序与 `panels` 一致）。 */
  onLayoutChange?: ((layout: readonly number[]) => void) | undefined;
  /** 是否拒绝拖动（把手仍在无障碍树里）。 */
  disabled?: boolean;
  /** 摆放用的额外类。 */
  className?: string | undefined;
}

/**
 * 画一组可调分栏。
 * @param props - 面板清单、排列方向与布局回调。
 * @returns 分栏（面板与它们之间的把手）。
 */
export function Resizable({
  panels,
  orientation = "horizontal",
  onLayoutChange,
  disabled = false,
  className,
}: ResizableProps): ReactNode {
  return (
    <UiResizable
      orientation={orientation}
      disabled={disabled}
      {...(onLayoutChange === undefined
        ? {}
        : {
            onLayoutChange: (layout: number[]) => {
              onLayoutChange(layout);
            },
          })}
      data-role="resizable"
      className={(state) => classes(resizableRecipe(state).root, className)}
    >
      {panels.map((panel, index) => (
        <Fragment key={panel.id}>
          <ResizablePanel
            id={panel.id}
            data-role="resizable-panel"
            data-value={panel.id}
            className={(state) => classes(resizableRecipe(state).panel)}
            {...(panel.defaultSize === undefined ? {} : { defaultSize: panel.defaultSize })}
            {...(panel.minSize === undefined ? {} : { minSize: panel.minSize })}
            {...(panel.maxSize === undefined ? {} : { maxSize: panel.maxSize })}
            {...(panel.collapsible === true ? { collapsible: true } : {})}
          >
            {panel.children}
          </ResizablePanel>
          {index < panels.length - 1 ? (
            <ResizableHandle
              data-role="resizable-handle"
              className={(state) => classes(resizableRecipe(state).handle)}
            />
          ) : null}
        </Fragment>
      ))}
    </UiResizable>
  );
}
