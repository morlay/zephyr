// 示例卡片的共享展示壳：一件组件一格（标题 + 说明 + 状态单元 + 状态清单）。
//
// 住在 `__examples__` 里（非生产面）：所有 example 都从这一份取；gallery 只经 `import.meta.glob` 收 examples，
// 反向依赖（examples 不 import gallery）才不会成环。
import type { ReactNode } from "react";
import { Stack, Text } from "@morlay/zephyr-ui";
import { cellsStyle, cellStyle, cellBodyStyle, cellLabelStyle } from "./shared.css.ts";

/** 一格状态：状态名写在这一格下方（`data-state` 供定位）。 */
export interface GalleryCellProps {
  /** 状态名（default / disabled / aria-disabled / focus-visible …）。 */
  readonly state: string;
  readonly children: ReactNode;
}

/**
 * 画一格状态。
 * @param props - 状态名与该状态下组件的样子。
 * @returns 状态单元。
 */
export function GalleryCell({ state, children }: GalleryCellProps): ReactNode {
  return (
    <div data-role="gallery-cell" data-state={state} className={cellStyle}>
      <div className={cellBodyStyle}>{children}</div>
      <span className={cellLabelStyle}>{state}</span>
    </div>
  );
}

/** 一件组件的陈列卡。 */
export interface GalleryDemoProps {
  /** 组件名。 */
  readonly name: string;
  /** 一句说明（状态口径或交互提示）；可省。 */
  readonly note?: ReactNode;
  /** 状态清单（卡片底部的一行小字：静态态与交互提示）。 */
  readonly states?: readonly string[];
  readonly children: ReactNode;
}

/**
 * 画一件组件的陈列卡。
 * @param props - 组件名、说明、状态清单与状态单元。
 * @returns 卡片。
 */
export function GalleryDemo({ name, note, states = [], children }: GalleryDemoProps): ReactNode {
  return (
    <Stack gap={8} boxed pad="card" data-role="gallery-demo" data-demo={name}>
      <Stack gap={2}>
        <Text size="sm" weight="medium">
          {name}
        </Text>
        {note === undefined ? null : (
          <Text size="xs" tone="tertiary">
            {note}
          </Text>
        )}
      </Stack>
      <div className={cellsStyle}>{children}</div>
      {states.length === 0 ? null : (
        <Text size="xs" tone="tertiary">
          状态：{states.join(" / ")}
        </Text>
      )}
    </Stack>
  );
}
